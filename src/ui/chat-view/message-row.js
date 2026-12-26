// ===================== ui/chat-view/message-row.js =====================
// DOM одной строки списка и запуск догрузки медиа в ней.
import { debugLog, errMsg } from '../../core/debug-log.js';
import { relativeDayLabel } from '../../core/dom-utils.js';
import { ICON_LOCK_CLOSED, ICON_LOCK_OPEN, icon } from '../../core/icons.js';
import { createLruMemo } from '../../core/lru-map.js';
import { loadModules, hasHook, runHook } from '../../core/modules.js';
import { html, raw, setHTML } from '../../core/safe-html.js';
import { state } from '../../core/state.js';
import { getLocale, t } from '../../i18n/t.js';

import { ticksHtml, renderBubble } from './bubble-renderers.js';
import { loadPlainImage } from './media-loader/defer-until-tap.js';
import { loadDeferredMedia } from './media-loader/encrypted-media.js';
import { loadQuoteThumbOrDefer } from './media-loader/quote-thumb.js';
import { classifySingleMedia } from './message-body-html.js';

// Чат 1:1: отправитель определяется направлением.
const senderOf = m => m.out ? state.myBareJid : state.activeChat;

// ---------- ПОСТРОЕНИЕ УЗЛОВ ----------
// Служебные строки (не сообщения): CSS-класс и текст.
const SERVICE_ROWS = {
  day:       { className: 'day-divider',      text: row => relativeDayLabel(new Date(row.time)) },
  unread:    { className: 'unread-divider',   text: () => t('chatView.unreadDivider') },
  downgrade: { className: 'downgrade-banner', text: () => t('chatView.downgradeBanner'), icon: 'warning' },
};

export function buildRowNode(row, senderByKey){
  const service = SERVICE_ROWS[row.kind];
  if(service){
    const div = document.createElement('div');
    div.className = service.className;
    setHTML(div, html`${service.icon ? html`${raw(icon(service.icon))} ` : ''}${service.text(row)}`);
    return div;
  }
  return buildMessageRowNode(row.m, row.mIdx, senderByKey, row.key);
}

// Замок шифрования рядом со временем; title экранируется через html``.
const lockHtml = m => html`<span class="lock" title="${m.encrypted ? 'OMEMO' : t('message.notEncrypted')}">${raw(m.encrypted ? ICON_LOCK_CLOSED : ICON_LOCK_OPEN)}</span>`;

// Один Intl.DateTimeFormat на локаль: toLocaleTimeString создавал бы форматтер на каждое сообщение.
const timeFormat = createLruMemo(4);
function formatMsgTime(time){
  const d = new Date(time);
  if(Number.isNaN(d.getTime())) return String(d); // как toLocaleTimeString: 'Invalid Date', без исключения
  const locale = getLocale();
  return timeFormat(locale, () => new Intl.DateTimeFormat(locale, {hour:'2-digit', minute:'2-digit'})).format(d);
}

// Содержимое пузыря (время/замок/галочки + renderBubble) для первичной отрисовки и точечного патча. Возвращает {html, senderJid}.
export function renderMessageContent(m){
  const time = formatMsgTime(m.time);
  return {
    ...renderBubble(m, classifySingleMedia(m.body), { lock: lockHtml(m), time, ticks: ticksHtml(m) }),
    // Чат 1:1: отправитель определяется направлением. Нужен для TOFU-доверия upload-хосту отправителя при скачивании чужих aesgcm://-вложений.
    senderJid: senderOf(m),
  };
}

// DOM одной строки сообщения (или строка с ошибкой, если сообщение повреждено). Отправитель (для догрузки медиа) кладётся в senderByKey: mountWindow запускает загрузчики только для созданных строк, не переиспользованных.
function buildMessageRowNode(m, mIdx, senderByKey, key){
  const row = document.createElement('div');
  row.className = 'msg-row ' + (m.out ? 'out' : 'in');
  // Индекс в state.messages[activeChat]: по нему свайп/выбор/патчи достают сообщение. Не путать с data-key (служебный, для diff).
  row.dataset.idx = mIdx;
  try{
    const rendered = renderMessageContent(m);
    setHTML(row, rendered.html);
    senderByKey.set(key, rendered.senderJid);
  }catch(e){
    // Одно повреждённое сообщение (например, body не строка) не должно ронять сборку окна - пропускаем только его.
    console.warn('не удалось отрисовать сообщение #' + mIdx + ' в чате ' + state.activeChat, e, m);
    debugLog('[render] сообщение #' + mIdx + ' повреждено и пропущено: ' + errMsg(e));
    setHTML(row, html`<div class="bubble">${raw(icon('warning'))} ${t('message.corrupted')}</div>`);
  }
  return row;
}

// Загрузчики по data-media-type плейсхолдера (media-placeholder.js:mediaAttrs); получают сам элемент, url и holdOff.
const MEDIA_LOADERS = {
  'plain-image': (host, url) => loadPlainImage(host, url),
  // Карточка «добавить пак стикеров» грузится отдельным чанком по требованию.
  stickerpack: (host, url, holdOff, senderJid) => loadModules().then(() => {
    if(hasHook('stickerPack')) runHook('stickerPack', host, url, senderJid);
    else host.textContent = t('stickers.unavailable');
  }),
  // Миниатюра медиа внутри цитаты - более лёгкая догрузка (media-loader/quote-thumb.js).
  'quote-thumb': (host, url, holdOff, senderJid) => loadQuoteThumbOrDefer(host, url, senderJid, holdOff),
  deferrable: (host, url, holdOff, senderJid) => loadDeferredMedia(host, url, holdOff, senderJid),
};

// Запускает загрузчики для всех плейсхолдеров внутри root (уже вставленного в DOM).
export function runMediaLoaders(root, senderJid){
  for(const host of root.querySelectorAll('[data-media-type]')){
    const { mediaType, mediaUrl, hold } = host.dataset;
    (MEDIA_LOADERS[mediaType] || MEDIA_LOADERS.deferrable)(host, mediaUrl, hold === 'true', senderJid);
  }
}
