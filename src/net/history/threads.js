// ===================== net/history/threads.js =====================
// Хранение переписки (state.messages) в store 'threads' и служебных данных (напр. id последнего
// сообщения) в 'meta'. Схема базы - schema.js.
//
// Тред лежит блоками по ключам [jid, n]; свежие сообщения дублируются в 'journal' до записи блока. Значения шифруются AES-GCM data-key'ом истории (`key`, см. crypto/omemo-vault.js:getHistoryStorageKey,
// передаётся из history.js). Ключи записей (jid/номер блока/имя meta) не шифруются.
//
// Легаси-запись meta (до шифрования) - значение без обёртки {v:1, iv, data} (см. isEncryptedRecord) -
// отдаётся как есть; следующий setMeta перезапишет её зашифрованной.
import { debugLog, errMsg } from '../../core/debug-log.js';
import { reqToPromise, txDone } from '../../core/idb.js';
import { encryptOmemoValue, decryptOmemoValue, isEncryptedRecord } from '../../crypto/omemo-vault.js';

const CHUNK_SIZE = 200;
const RECENT_CHUNKS = 2;
const OLDER_BATCH = 10;    // блоков за один шаг догрузки, чтобы не блокировать UI  // сколько последних блоков треда читается при входе

// Что лежит на диске: db -> Map<jid, Map<n, копии сообщений блока>>. Неизменившиеся блоки повторно не шифруются и не пишутся.
// Блоки, которых здесь нет (ещё не загружены или не расшифрованы), saveThread не трогает.
const written = new WeakMap();
// db -> WeakMap<сообщение, n>: границы блоков не зависят от позиции в списке, удаление меняет только свой блок.
const owners = new WeakMap();
// db -> Map<jid, наибольший n на диске>: новый блок не должен затереть незагруженный или нечитаемый.
const lastChunk = new WeakMap();
// db -> Map<jid, Map<id, promise записи>>: что лежит в 'journal' и должно быть удалено вместе с записью треда.
const journaled = new WeakMap();
// db -> Map<jid, число clearThread>: отменяет догрузку стёртого треда.
const cleared = new WeakMap();
// Старые блоки, отложенные до loadOlder(): db -> Map<jid, [n...]>.
const older = new WeakMap();
// Операции над одним тредом идут строго по очереди, иначе снимки разойдутся с диском.
const queues = new WeakMap();

function perDb(map, db){
  if(!map.has(db)) map.set(db, new Map());
  return map.get(db);
}

function perThread(map, db, jid, create){
  const threads = perDb(map, db);
  if(!threads.has(jid)) threads.set(jid, create());
  return threads.get(jid);
}

function ownersOf(db){
  if(!owners.has(db)) owners.set(db, new WeakMap());
  return owners.get(db);
}

const copyOf = (messages) => messages.map(m => ({ ...m }));

// Значения полей сравниваются по ===, без сериализации. Вложенный объект мог измениться на месте,
// поэтому сообщение с ним всегда считается изменённым (лишняя запись безопаснее пропущенной).
function sameMessage(a, b){
  let fields = 0;
  for(const k in a){
    const v = a[k];
    if(v !== b[k] || (v !== null && typeof v === 'object')) return false;
    fields++;
  }
  for(const k in b) fields--;
  return fields === 0;
}

const sameChunk = (messages, saved) =>
  saved?.length === messages.length && messages.every((m, i) => sameMessage(m, saved[i]));

function enqueue(db, jid, task){
  const queue = perDb(queues, db);
  const next = (queue.get(jid) || Promise.resolve()).catch(() => {}).then(task);
  queue.set(jid, next);
  return next;
}

// Все записи [jid, *].
const threadRange = (jid) => IDBKeyRange.bound([jid], [jid, []]);

// Читает и расшифровывает блоки ns треда jid. Нечитаемые копируются в 'meta' и остаются на месте.
async function readChunks(db, jid, ns, key){
  const store = db.transaction('threads', 'readonly').objectStore('threads');
  const vals = await Promise.all(ns.map(n => reqToPromise(store.get([jid, n]))));
  const chunks = [];
  for(let i = 0; i < ns.length; i++){
    try{
      chunks.push([ns[i], await decryptOmemoValue(key, vals[i])]);
    }catch(e){
      debugLog('[history] не удалось расшифровать блок ' + ns[i] + ' треда "' + jid + '": ' + errMsg(e));
      await backupUndecryptable(db, jid + ':' + ns[i], vals[i]);
    }
  }
  return chunks;
}

// Запоминает прочитанные блоки и возвращает их сообщения. Синхронна: снимок и список обновляются в одном тике.
function adopt(db, jid, chunks){
  const snapshot = perThread(written, db, jid, () => new Map());
  const own = ownersOf(db);
  const messages = [];
  for(const [n, chunk] of chunks){
    snapshot.set(n, copyOf(chunk));
    for(const m of chunk){ own.set(m, n); messages.push(m); }
  }
  return messages;
}

// {jid: [последние сообщения]} плюс сообщения из 'journal', не успевшие попасть в блоки. Остальное - loadOlder().
export async function loadRecent(db, key){
  if(!db) return {};
  const keys = await reqToPromise(db.transaction('threads', 'readonly').objectStore('threads').getAllKeys());
  const numbers = new Map();
  for(const [jid, n] of keys){
    if(!numbers.has(jid)) numbers.set(jid, []);
    numbers.get(jid).push(n);
  }
  const result = {};
  const rest = perDb(older, db);
  rest.clear();
  for(const [jid, ns] of numbers){
    perDb(lastChunk, db).set(jid, ns.at(-1));
    if(ns.length > RECENT_CHUNKS) rest.set(jid, ns.slice(0, -RECENT_CHUNKS));
    result[jid] = adopt(db, jid, await readChunks(db, jid, ns.slice(-RECENT_CHUNKS), key));
  }
  await recoverJournal(db, key, result);
  return result;
}

// Догружает старые блоки по одному треду; onThread(jid, messages) должен дописать их в начало списка синхронно.
export async function loadOlder(db, key, onThread){
  if(!db) return;
  const rest = perDb(older, db);
  for(const [jid, ns] of [...rest]){
    const generation = perDb(cleared, db).get(jid) || 0;
    // От новых к старым: каждая пачка дописывается в начало списка.
    for(let end = ns.length; end > 0; end -= OLDER_BATCH){
      await enqueue(db, jid, async () => {
        const chunks = await readChunks(db, jid, ns.slice(Math.max(0, end - OLDER_BATCH), end), key);
        if((perDb(cleared, db).get(jid) || 0) !== generation) return;
        onThread(jid, adopt(db, jid, chunks));
      });
      await new Promise(resolve => setTimeout(resolve));
    }
    rest.delete(jid);
  }
}

// Весь архив устройства сразу.
export async function loadAll(db, key){
  const result = await loadRecent(db, key);
  await loadOlder(db, key, (jid, messages) => { result[jid] = messages.concat(result[jid] || []); });
  return result;
}

// Кладёт в 'journal' новые сообщения из конца списка, ещё не записанные блоками: одно маленькое значение
// пишется сразу, не дожидаясь отложенной записи треда.
export function journalTail(db, jid, messages, key){
  if(!db) return;
  const own = ownersOf(db);
  const entries = perThread(journaled, db, jid, () => new Map());
  for(let i = messages.length - 1; i >= 0; i--){
    const m = messages[i];
    if(!m?.id || own.has(m) || entries.has(m.id)) break;
    const write = encryptOmemoValue(key, m)
      .then(rec => put(db, 'journal', [jid, m.id], rec))
      .catch(e => debugLog('[history] не удалось записать в journal: ' + errMsg(e)));
    entries.set(m.id, write);
  }
}

async function recoverJournal(db, key, result){
  const store = db.transaction('journal', 'readonly').objectStore('journal');
  const [keys, vals] = await Promise.all([reqToPromise(store.getAllKeys()), reqToPromise(store.getAll())]);
  const recovered = new Map();
  for(let i = 0; i < keys.length; i++){
    const [jid, id] = keys[i];
    try{
      const m = await decryptOmemoValue(key, vals[i]);
      perThread(journaled, db, jid, () => new Map()).set(id, Promise.resolve());
      if(!recovered.has(jid)) recovered.set(jid, []);
      recovered.get(jid).push(m);
    }catch(e){
      debugLog('[history] не удалось расшифровать запись journal треда "' + jid + '": ' + errMsg(e));
    }
  }
  for(const [jid, messages] of recovered){
    const list = (result[jid] ??= []);
    const known = new Set(list.map(m => m.id));
    list.push(...messages.filter(m => !known.has(m.id)));
    list.sort((a, b) => (a.time || 0) - (b.time || 0));
    await saveThread(db, jid, list, key);
  }
}

// Резервная копия нечитаемого блока треда (неверный ключ, повреждение), чтобы перезапись
// не уничтожила единственную копию. Повторно не шифруется - запись уже зашифрована.
async function backupUndecryptable(db, id, rawRecord){
  try{
    const tx = db.transaction('meta', 'readwrite');
    const store = tx.objectStore('meta');
    const bkKey = 'corrupt:' + id;
    if(await reqToPromise(store.get(bkKey)) === undefined) store.put(rawRecord, bkKey);
    await txDone(tx);
  }catch(e){
    debugLog('[history] не удалось сохранить резервную копию "' + id + '": ' + errMsg(e));
  }
}

async function put(db, storeName, key, value){
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).put(value, key);
  await txDone(tx);
}

// Раскладывает список по блокам, сохраняя прежнюю принадлежность сообщений. n не убывает вдоль списка.
function splitIntoChunks(messages, own, maxN){
  // Прежний номер действует, только если он не больше номеров всех следующих сообщений.
  const known = new Array(messages.length);
  let limit = Infinity, lastKnown = -1, firstKnown;
  for(let i = messages.length - 1; i >= 0; i--){
    const n = own.get(messages[i]);
    if(n === undefined || n > limit) continue;
    known[i] = limit = firstKnown = n;
    if(lastKnown < 0) lastKnown = i;
  }
  const groups = new Map();
  let current;
  messages.forEach((m, i) => {
    let n = known[i] ?? current ?? firstKnown ?? ++maxN;
    // Новый блок открывается только в конце треда, чтобы не сдвигать существующие.
    if(known[i] === undefined && i > lastKnown && groups.get(n)?.length >= CHUNK_SIZE) n = ++maxN;
    if(!groups.has(n)) groups.set(n, []);
    groups.get(n).push(m);
    current = n;
  });
  return { groups, maxN };
}

// Пишет только изменившиеся блоки и одной транзакцией чистит 'journal'.
export async function saveThread(db, jid, messages, key){
  if(!db) return;
  await enqueue(db, jid, async () => {
    // Снимок до первого await: messages может измениться, пока идёт шифрование.
    const snapshot = perThread(written, db, jid, () => new Map());
    const own = ownersOf(db);
    const { groups, maxN } = splitIntoChunks(messages, own, perDb(lastChunk, db).get(jid) ?? -1);
    const next = new Map();
    const dirty = [];
    for(const [n, list] of groups){
      const saved = snapshot.get(n);
      if(sameChunk(list, saved)){
        next.set(n, saved);
        // Объект могли заменить равным по содержимому - запоминаем его блок.
        for(const m of list) own.set(m, n);
      }else{
        const copy = copyOf(list);
        next.set(n, copy);
        dirty.push([n, list.slice(), copy]);
      }
    }
    const entries = perThread(journaled, db, jid, () => new Map());
    const taken = [...entries];

    const changed = [];
    for(const [n, , copy] of dirty) changed.push([n, await encryptOmemoValue(key, copy)]);
    await Promise.all(taken.map(([, write]) => write));
    const tx = db.transaction(['threads', 'journal'], 'readwrite');
    const store = tx.objectStore('threads');
    changed.forEach(([n, rec]) => store.put(rec, [jid, n]));
    [...snapshot.keys()].filter(n => !next.has(n)).forEach(n => store.delete([jid, n]));
    taken.forEach(([id]) => tx.objectStore('journal').delete([jid, id]));
    await txDone(tx);

    perDb(written, db).set(jid, next);
    perDb(lastChunk, db).set(jid, maxN);
    for(const [n, list] of dirty) for(const m of list) own.set(m, n);
    taken.forEach(([id]) => entries.delete(id));
  });
}

export async function clearThread(db, jid){
  if(!db) return;
  perDb(cleared, db).set(jid, (perDb(cleared, db).get(jid) || 0) + 1);
  await enqueue(db, jid, async () => {
    const pending = [...(perDb(journaled, db).get(jid)?.values() || [])];
    await Promise.all(pending);
    const tx = db.transaction(['threads', 'journal'], 'readwrite');
    tx.objectStore('threads').delete(threadRange(jid));
    tx.objectStore('journal').delete(threadRange(jid));
    await txDone(tx);
    [written, lastChunk, journaled, older].forEach(map => perDb(map, db).delete(jid));
  });
}

// ---- служебные данные (напр. кэш ссылок стикеров) ----
export async function getMeta(db, key, cryptoKey){
  if(!db) return null;
  const val = (await reqToPromise(db.transaction('meta', 'readonly').objectStore('meta').get(key))) ?? null;
  if(!isEncryptedRecord(val)) return val;
  try{
    return await decryptOmemoValue(cryptoKey, val);
  }catch(e){
    debugLog('[history] не удалось расшифровать meta "' + key + '": ' + errMsg(e));
    return null;
  }
}

export async function setMeta(db, key, val, cryptoKey){
  if(!db) return;
  await put(db, 'meta', key, await encryptOmemoValue(cryptoKey, val));
}
