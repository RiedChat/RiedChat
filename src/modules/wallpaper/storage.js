// ===================== modules/wallpaper/storage.js =====================
// Хранение обоев (IndexedDB, на аккаунт): по одному значению на область - фон чата, шапка, панель ввода.
// 4K data URL не помещается в квоту localStorage. get() синхронный, читает кэш, который заполняет loadWallpapers().
import { reqToPromise, txDone } from '../../core/idb.js';
import { state } from '../../core/state.js';
import { accountKey, lsGet, lsRemove, lsSet, openIndexedDb } from '../../core/storage.js';

const DB_NAME = 'riedchat-wallpapers';
const STORE = 'wallpapers';

let dbPromise = null;
const db = () =>
  (dbPromise ??= openIndexedDb(DB_NAME, 1, {
    onUpgrade: (d) => d.createObjectStore(STORE),
  }));

const cache = new Map();

// До входа аккаунта ещё нет: берём скин последнего вошедшего, чтобы экран входа тоже был оформлен.
const LAST_ACCOUNT_KEY = 'xmppSkinAccount';
const slotKey = (name) => (state.myBareJid ? accountKey(name) : name + '_' + lsGet(LAST_ACCOUNT_KEY, ''));

export const rememberSkinAccount = () => {
  if (state.myBareJid) lsSet(LAST_ACCOUNT_KEY, state.myBareJid);
};

function slotStore(name) {
  return {
    get: () => cache.get(slotKey(name)) ?? null,
    async load() {
      const key = slotKey(name);
      try {
        const tx = (await db()).transaction(STORE, 'readonly');
        const saved = await reqToPromise(tx.objectStore(STORE).get(key));
        if (saved) {
          cache.set(key, saved);
          return;
        }
        // Перенос обоев, сохранённых прежней версией в localStorage.
        const legacy = lsGet(key, null);
        if (legacy && (await this.set(legacy, key))) lsRemove(key);
        else if (legacy) cache.set(key, legacy);
      } catch {
        const legacy = lsGet(key, null);
        if (legacy) cache.set(key, legacy);
      }
    },
    async set(value, key = accountKey(name)) {
      try {
        const tx = (await db()).transaction(STORE, 'readwrite');
        if (value == null) tx.objectStore(STORE).delete(key);
        else tx.objectStore(STORE).put(value, key);
        await txDone(tx);
      } catch {
        return false;
      }
      if (value == null) {
        cache.delete(key);
        lsRemove(key);
      } else cache.set(key, value);
      return true;
    },
  };
}

// prefix - префикс id элементов в модалке профиля.
export const SLOTS = [
  { prefix: 'wallpaper', target: '#messages', store: slotStore('xmppWallpaper'), key: 'chat' },
  { prefix: 'wallpaper-head', target: '.chat-head', store: slotStore('xmppWallpaperHead'), key: 'header' },
  { prefix: 'wallpaper-composer', target: '#composer', store: slotStore('xmppWallpaperComposer'), key: 'input_background' },
  { prefix: 'wallpaper-bar', target: '.composer-bar', store: slotStore('xmppWallpaperBar'), key: 'input_field' },
  // Скины сообщений: пузыри создаются динамически, поэтому картинка задаётся CSS-переменной и классом на #messages.
  { prefix: 'wallpaper-bubble', skin: 'bubble', store: slotStore('xmppSkinBubble'), key: 'bubble' },
  { prefix: 'wallpaper-border', skin: 'border', store: slotStore('xmppSkinBorder'), key: 'border' },
  { prefix: 'wallpaper-text', skin: 'text', store: slotStore('xmppSkinText'), key: 'text' },
  { prefix: 'wallpaper-overlay', skin: 'overlay', store: slotStore('xmppSkinOverlay'), key: 'overlay' },
  { prefix: 'wallpaper-icons', icons: true, store: slotStore('xmppSkinIcons'), key: 'icons' },
];

// Свои скины светлой темы: отдельные ключи, store - скины тёмной (прежние ключи).
const DARK_KEYS = [
  'xmppWallpaper', 'xmppWallpaperHead', 'xmppWallpaperComposer', 'xmppWallpaperBar', 'xmppSkinBubble',
  'xmppSkinBorder', 'xmppSkinText', 'xmppSkinOverlay', 'xmppSkinIcons',
];
SLOTS.forEach((slot, i) => {
  slot.lightStore = slotStore(DARK_KEYS[i] + 'Light');
});

export const isLightTheme = () => document.documentElement.dataset.theme === 'light';

export const loadWallpapers = () =>
  Promise.all(SLOTS.flatMap((slot) => [slot.store.load(), slot.lightStore.load()]));
