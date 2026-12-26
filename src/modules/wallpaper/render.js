// ===================== modules/wallpaper/render.js =====================
// Применение обоев к чату, шапке и панели ввода; пересчёт фиксированного background-size при resize. Хранение - storage.js, UI - modal.js.
import { $, debounce } from '../../core/dom-utils.js';
import { dataUrlOf } from '../../core/image-utils.js';

import { invertImage } from './invert.js';
import { SLOTS, isLightTheme, rememberSkinAccount } from './storage.js';
import { setTextSkin } from './text-skin.js';

const [chatSlot] = SLOTS;
const barSlots = SLOTS.slice(1).filter((slot) => slot.target);
const skinSlots = SLOTS.filter((slot) => slot.skin);

// Картинки, применённые сейчас (с учётом темы): slot.key -> {b64, type} | null.
let active = new Map();
const inverted = new Map(); // slot.key -> { src, out }
let applyRun = 0;

async function imageFor(slot){
  const dark = slot.store.get();
  if(!isLightTheme()) return dark;
  const own = slot.lightStore.get();
  if(own?.b64) return own;
  if(!dark?.b64) return null;
  const cached = inverted.get(slot.key);
  if(cached?.src === dark.b64) return cached.out;
  try{
    const out = await invertImage(dark);
    inverted.set(slot.key, { src: dark.b64, out });
    return out;
  }catch{
    return dark;
  }
}

// Применяет сохранённые обои; вызывается при входе (connection.js:onLoggedIn) и после сохранения в профиле.
export async function applyWallpaper(){
  rememberSkinAccount();
  const run = ++applyRun;
  const images = await Promise.all(SLOTS.map(async (slot) => [slot.key, await imageFor(slot)]));
  // Пока инвертировали, могли снова сменить тему или скин.
  if(run !== applyRun) return;
  active = new Map(images);
  applyBarWallpapers();
  applySkins();
  setTextSkin(!!active.get('text')?.b64);
  applyIconSkin();
  const messagesEl = $('messages');
  if(!messagesEl) return;
  const wallpaper = active.get(chatSlot.key);
  if(wallpaper && wallpaper.b64){
    messagesEl.style.backgroundImage = `url(${dataUrlOf(wallpaper.b64, wallpaper.type)})`;
    applyWallpaperSizing(messagesEl, wallpaper);
  } else {
    messagesEl.style.backgroundImage = '';
    messagesEl.style.backgroundSize = '';
  }
}

// Шапка и панель ввода: невысокие полосы, клавиатура на их высоту не влияет - хватает CSS cover (wallpaper.css).
function applyBarWallpapers(){
  for(const { target, key } of barSlots){
    const wallpaper = active.get(key);
    const image = wallpaper?.b64 ? `url(${dataUrlOf(wallpaper.b64, wallpaper.type)})` : '';
    // .composer-bar два (ввод текста и запись голосового).
    for(const el of document.querySelectorAll(target)){
      el.style.backgroundImage = image;
      el.classList.toggle('has-wallpaper', !!image);
    }
  }
}

// blob: URL вместо data URL: Chrome отбрасывает var() с подстановкой больше ~2 МБ.
const skinUrls = new Map(); // skin -> { b64, url }

function toBlobUrl({ b64, type }){
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return URL.createObjectURL(new Blob([bytes], { type: type || 'image/jpeg' }));
}

function applySkins(){
  const root = document.documentElement;
  for(const { skin, key } of skinSlots){
    const image = active.get(key);
    const b64 = image?.b64;
    const old = skinUrls.get(skin);
    root.classList.toggle('skin-' + skin, !!b64);
    if(old?.b64 === b64) continue;
    if(old) URL.revokeObjectURL(old.url);
    if(!b64){
      skinUrls.delete(skin);
      root.style.removeProperty('--skin-' + skin);
      continue;
    }
    const url = toBlobUrl(image);
    skinUrls.set(skin, { b64, url });
    root.style.setProperty('--skin-' + skin, `url(${url})`);
  }
}

// Скин SVG-иконок: картинка через <pattern> вместо currentColor в stroke/fill.
// Стиль вставляется из JS, чтобы url(#id) разрешался относительно документа, а не CSS-файла сборки.
const iconSlot = SLOTS.find((slot) => slot.icons);
const ICON_PAINT_ID = 'riedchat-icon-skin';

function applyIconSkin(){
  const wallpaper = active.get(iconSlot.key);
  let host = $(ICON_PAINT_ID + '-host');
  if(!wallpaper?.b64){
    host?.remove();
    return;
  }
  if(!host){
    host = document.createElement('div');
    host.id = ICON_PAINT_ID + '-host';
    host.innerHTML = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><pattern id="${ICON_PAINT_ID}" patternUnits="userSpaceOnUse" width="24" height="24"><image width="24" height="24" preserveAspectRatio="xMidYMid slice"/></pattern></svg><style>svg.icon-svg:not(.send-btn > svg), .call-btn:not(.call-btn-accept) > svg{ --icon-paint:url(#${ICON_PAINT_ID}); stroke:url(#${ICON_PAINT_ID}); } html:not(.skin-overlay) .msg-row.out .voice-play svg{ fill:url(#${ICON_PAINT_ID}); }</style>`;
    document.body.appendChild(host);
  }
  host.querySelector('image').setAttribute('href', dataUrlOf(wallpaper.b64, wallpaper.type));
}

// Считает background-size вручную и ставит ФИКСИРОВАННЫМИ px (не "cover" в CSS).
//
// Проблема: "cover" пересчитывается на каждый reflow. #messages меняет высоту при открытии/закрытии клавиатуры
// (features/viewport.js, --app-vh), и обои мерцают/сдвигаются.
// Решение: считаем "cover" один раз от СТАБИЛЬНЫХ window.innerWidth/innerHeight (layout viewport, на большинстве
// мобильных браузеров не уменьшается клавиатурой, в отличие от visualViewport) и пересчитываем только на настоящий resize (поворот, ресайз окна).
// Последние размеры окна нужны, чтобы отличить resize от клавиатуры (см. обработчик resize ниже).
let lastWallpaperW = window.innerWidth;
let lastWallpaperH = window.innerHeight;

function applyWallpaperSizing(messagesEl, wallpaper){
  const img = new Image();
  img.onload = () => {
    // Пока грузилась картинка, обои могли смениться или сброситься - не перетираем более новое состояние.
    const current = active.get(chatSlot.key);
    if(!current || current.b64 !== wallpaper.b64) return;
    const boxW = window.innerWidth || document.documentElement.clientWidth || 1;
    const boxH = window.innerHeight || document.documentElement.clientHeight || 1;
    lastWallpaperW = boxW; lastWallpaperH = boxH;
    const scale = Math.max(boxW / img.naturalWidth, boxH / img.naturalHeight) || 1;
    const w = Math.ceil(img.naturalWidth * scale);
    const h = Math.ceil(img.naturalHeight * scale);
    messagesEl.style.backgroundSize = w + 'px ' + h + 'px';
  };
  img.src = dataUrlOf(wallpaper.b64, wallpaper.type);
}

// Пересчитываем размер только на настоящий window resize (поворот, ресайз окна); на window.visualViewport специально не подписываемся.
//
// На iOS Safari innerHeight с клавиатурой не меняется, но на многих Android-браузерах уменьшается, и resize срабатывает от клавиатуры.
// Отличаем по ширине: клавиатура меняет только высоту и только уменьшает. Ширина та же, а высота меньше - это клавиатура, размер не трогаем.
const recalcWallpaperSizing = debounce(() => {
  const w = window.innerWidth, h = window.innerHeight;
  const widthChanged = w !== lastWallpaperW;
  const grewTaller = h > lastWallpaperH;
  if(!widthChanged && !grewTaller) return; // похоже на клавиатуру (Android) - не пересчитываем
  lastWallpaperW = w; lastWallpaperH = h;
  const wallpaper = active.get(chatSlot.key);
  const messagesEl = $('messages');
  if(wallpaper && wallpaper.b64 && messagesEl) applyWallpaperSizing(messagesEl, wallpaper);
}, 200);
window.addEventListener('resize', recalcWallpaperSizing);
