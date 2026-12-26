// ===================== net/history/schema.js =====================
// Схема IndexedDB истории: версия и object store'ы. Модуль без импортов - его используют
// и главный поток (history.js), и воркер (media-worker.js), который не может импортировать history.js (тянет state и i18n).
export const DB_VERSION = 6;
// v3: добавлено хранилище 'mediaCache' (расшифрованные медиа-blob'ы по URL).
// v4: индекс 'ts_size' в 'mediaCache' - вытеснение без чтения самих файлов; старый кэш сбрасывается.
// v5: 'threads' хранится блоками по ключам [jid, n]; старая переписка не переносится.
// v6: 'journal' - только что появившиеся сообщения по ключам [jid, id] до записи их блока.
const DB_STORES = ['threads', 'meta', 'mediaCache', 'journal'];

// Для onupgradeneeded: доводит базу до актуальной схемы, не трогая 'meta'.
export function upgradeSchema(db, oldVersion){
  const drop = (name) => { if(db.objectStoreNames.contains(name)) db.deleteObjectStore(name); };
  if(oldVersion < 4) drop('mediaCache');
  if(oldVersion < 5) drop('threads');
  DB_STORES.forEach(name => {
    if(db.objectStoreNames.contains(name)) return;
    const store = db.createObjectStore(name);
    if(name === 'mediaCache') store.createIndex('ts_size', ['ts', 'size']);
  });
}

export const dbNameFor = (bareJid) => 'chatHistory_' + bareJid.replace(/[^a-zA-Z0-9]/g, '_');
