// ===================== net/vcard-storage.js =====================
// Хранение своего профиля и кэша профилей контактов. Протокол vCard - net/vcard.js.
// Профиль и аватарки - в IndexedDB (GIF до 10 МБ не помещается в квоту localStorage). get()/all() синхронные,
// читают кэш, который при входе заполняет loadVCardCache(). Ники - в localStorage.
import { debugLog, errMsg } from '../core/debug-log.js';
import { reqToPromise, txDone } from '../core/idb.js';
import { accountKey, accountMap, lsGet, lsRemove, openIndexedDb } from '../core/storage.js';

const STORE = 'avatars';
let dbPromise = null;
const db = () =>
  (dbPromise ??= openIndexedDb('riedchat-avatars', 1, {
    onUpgrade: (d) => d.createObjectStore(STORE),
  }));

const cache = new Map();
const profileKey = () => accountKey('profile');
const avatarPrefix = () => accountKey('avatar') + '|';

// value == null - удалить. Кэш меняется сразу, диск - следом.
async function save(key, value){
  if(value == null) cache.delete(key);
  else cache.set(key, value);
  try{
    const tx = (await db()).transaction(STORE, 'readwrite');
    if(value == null) tx.objectStore(STORE).delete(key);
    else tx.objectStore(STORE).put(value, key);
    await txDone(tx);
    return true;
  }catch(e){
    debugLog('[avatar] не удалось сохранить: ' + errMsg(e));
    return false;
  }
}

export async function loadVCardCache(){
  try{
    const store = (await db()).transaction(STORE, 'readonly').objectStore(STORE);
    const [keys, values] = await Promise.all([reqToPromise(store.getAllKeys()), reqToPromise(store.getAll())]);
    keys.forEach((key, i) => cache.set(key, values[i]));
  }catch(e){
    debugLog('[avatar] не удалось прочитать кэш: ' + errMsg(e));
  }
  // Перенос из localStorage (прежние версии).
  const oldProfile = accountKey('xmppProfile');
  const oldAvatars = accountKey('xmppContactAvatar');
  const profile = lsGet(oldProfile, null);
  if(profile && (cache.has(profileKey()) || await save(profileKey(), profile))) lsRemove(oldProfile);
  const avatars = Object.entries(lsGet(oldAvatars, {}));
  const moved = await Promise.all(avatars.map(([jid, value]) =>
    cache.has(avatarPrefix() + jid) || save(avatarPrefix() + jid, value)));
  if(moved.every(Boolean)) lsRemove(oldAvatars);
}

// ---------------- СВОЙ ПРОФИЛЬ (на аккаунт) ----------------
// {nickname: string, photoB64: string|null, photoType: string|null, photoHash: string}
// photoHash хранится отдельно - не пересчитывать SHA-1 на каждую отправку presence.
export const profileStore = {
  get: () => cache.get(profileKey()) ?? null,
  set: (value) => save(profileKey(), value),
};

// ---------------- КЭШ ПРОФИЛЕЙ КОНТАКТОВ (на аккаунт) ----------------
export const contactNickStore = accountMap('xmppContactNick');
// {hash, dataUrl} по jid
export const contactAvatarStore = {
  all(){
    const prefix = avatarPrefix();
    return Object.fromEntries([...cache]
      .filter(([key]) => key.startsWith(prefix))
      .map(([key, value]) => [key.slice(prefix.length), value]));
  },
  set: (jid, value) => save(avatarPrefix() + jid, value),
  delete: (jid) => save(avatarPrefix() + jid, null),
};
