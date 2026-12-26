// Расшифровка файлов XEP-0454 (OMEMO Media Sharing).
// Клиент грузит файл через HTTP Upload (XEP-0363) зашифрованным одноразовым AES-256-GCM ключом,
// в сообщении передаёт ссылку
//   aesgcm://host:port/path#<hex(iv)><hex(key)>
// Файл качаем по https:// (замена схемы) и расшифровываем в браузере.
//
// Скачивание, расшифровка и запись в кэш выполняются в Worker'е (net/media-worker/media-worker.js,
// через net/media/worker-client.js). Определение типа файла - net/media/mime-kind.js.
// Здесь: in-memory кэш и логика (primeLocalBlob/decrypt).
import { attempt } from '../core/debug-log.js';
import { state } from '../core/state.js';

import { history } from './history.js';
import { kindOfFile } from './media/mime-kind.js';
import { request } from './media/worker-client.js';

// Кэш в памяти вкладки: не расшифровывать ссылку повторно при каждом рендере.
const cache = new Map();  // aesgcmUrl -> {status:'loading'|'done'|'error', blobUrl, kind, promise, progressListeners}

// Предзагрузка на диск: строго по одному файлу, последние отрисованные - первыми.
const queue = [];            // {url, senderJid, isWanted}
const prefetching = new Map(); // url -> {promise, listeners}
let queueRunning = false;

function workerArgs(url, senderJid){
  let senderDomain = null;
  try{ senderDomain = senderJid ? Strophe.getDomainFromJid(senderJid) : null; }catch{}
  return { url, dbName: history.dbName, allowedHosts: state.trustedUploadHosts.slice(), senderDomain };
}

async function runQueue(){
  if(queueRunning) return;
  queueRunning = true;
  while(queue.length){
    const { url, senderJid, isWanted } = queue.pop();
    // Уже открыто пользователем или сообщение ушло из окна - не качаем.
    if(cache.has(url) || !isWanted() || !history.dbName) continue;
    const task = { listeners: [] };
    prefetching.set(url, task);
    task.promise = attempt('media', 'не удалось заранее скачать файл', () =>
      request({ type:'prefetch', ...workerArgs(url, senderJid) },
        (pct) => task.listeners.forEach(fn => { try{ fn(pct); }catch{} })));
    await task.promise;
    prefetching.delete(url);
  }
  queueRunning = false;
}

export const media = {
  prefetch(url, senderJid, isWanted = () => true){
    queue.push({ url, senderJid, isWanted });
    // Запуск после текущей отрисовки: очередь начнётся с последнего (нижнего) видео.
    queueMicrotask(runQueue);
  },

  getCached(url){ return cache.get(url); },

  // Освобождает расшифрованный файл в памяти (постоянный кэш на диске не трогает).
  release(url){
    const entry = cache.get(url);
    if(!entry) return;
    cache.delete(url);
    entry.released = true;
    if(entry.blobUrl) URL.revokeObjectURL(entry.blobUrl);
  },

  // Вызывается сразу после отправки своего файла (upload.js), пока есть оригинальный File:
  // не качаем и не расшифровываем его заново при рендере, нет "загрузка медиа…".
  primeLocalBlob(url, file){
    if(!url || !file) return;
    try{
      const kind = kindOfFile(file);
      // Видео в памяти не держим: при нажатии оно читается из постоянного кэша.
      if(kind !== 'video'){
        cache.set(url, { status:'done', blobUrl: URL.createObjectURL(file), kind, progressListeners: [] });
      }

      // Фоновая запись в кэш через воркер - размер не важен.
      if(history.dbName){
        attempt('media', 'не удалось отправить файл в воркер для кэширования', () =>
          request({ type:'store', url, blob: file, kind, dbName: history.dbName }));
      }
    }catch(e){
      console.warn('media: не удалось закэшировать локально отправленный файл', e);
    }
  },

  // senderJid - bareJid отправителя (для своего файла - undefined/наш, хватает allowedHosts).
  // Нужен для доверия upload-хосту собеседника (TOFU, как identity-ключи OMEMO);
  // см. net/media-worker/fetch-decrypt.js.
  async decrypt(aesgcmUrl, onProgress, senderJid){
    const cached = cache.get(aesgcmUrl);
    if(cached){
      if(cached.status !== 'loading') return cached;
      if(onProgress) cached.progressListeners.push(onProgress);
      return cached.promise;
    }
    const entry = { status:'loading', progressListeners: onProgress ? [onProgress] : [] };
    cache.set(aesgcmUrl, entry);
    const promise = (async () => {
      try{
        // Этот файл сейчас скачивается заранее - дожидаемся, чтобы не качать дважды.
        const task = prefetching.get(aesgcmUrl);
        if(task){
          task.listeners.push(...entry.progressListeners);
          await task.promise;
        }
        const dbName = history.dbName;
        // Воркер не видит мутаций state (uploadComponentJid/trustedUploadHosts) - allowlist передаём
        // с каждым запросом.
        const allowedHosts = state.trustedUploadHosts.slice();
        // Strophe.getDomainFromJid есть только в главном потоке - домен считаем здесь.
        let senderDomain = null;
        // Невалидный JID не должен рвать расшифровку: senderDomain лишь уточняет allowlist, при ошибке null.
        try{ senderDomain = senderJid ? Strophe.getDomainFromJid(senderJid) : null; }catch{}
        const msg = await request(
          { type:'decrypt', url: aesgcmUrl, dbName, allowedHosts, senderDomain },
          // Слушатель - чужой код (UI мог размонтироваться); его исключение не должно прерывать decrypt.
          (pct) => entry.progressListeners.forEach(fn => { try{ fn(pct); }catch{} })
        );
        if(!msg.ok) throw new Error(msg.error || 'не удалось расшифровать медиа');

        // Освободили, пока расшифровывалось: blob-URL не создаём.
        if(entry.released) return entry;
        entry.status = 'done';
        entry.blobUrl = URL.createObjectURL(msg.blob);
        entry.kind = msg.kind;
        return entry;
      }catch(e){
        console.error('aesgcm: ошибка расшифровки медиа', aesgcmUrl, e);
        entry.status = 'error';
        entry.error = e;
        if(cache.get(aesgcmUrl) === entry) cache.delete(aesgcmUrl);  // ошибку не кэшируем - следующий вызов повторит загрузку
        return entry;
      }
    })();
    entry.promise = promise;
    return promise;
  }
};
