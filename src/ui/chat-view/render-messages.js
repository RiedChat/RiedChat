// ===================== ui/chat-view/render-messages.js =====================
// Рендер списка сообщений чата (инлайн-медиа, цитаты, галочки). План строк - window-rows.js, DOM строки - message-row.js, точечные патчи - message-patch.js.
//
// ПРОИЗВОДИТЕЛЬНОСТЬ (riedchat-perf-notes.md, п.1): раньше каждый renderMessages() пересобирал весь DOM истории вместе со смонтированными плеерами. Теперь два слоя:
//   - list-diff.js    - keyed-diff узлов #messages: строка с известным data-key переиспользуется;
//   - virtual-list.js - в DOM монтируется только окно по индексам сообщений (растёт по краям при скролле).
// Служебные строки (дни/плашка непрочитанных/даунгрейд) строятся только для сообщений окна, поэтому DOM-операции и просчёт пропорциональны окну, а не истории.
import { $, isUnread, isNearBottom, scrollToBottom } from '../../core/dom-utils.js';
import { icon } from '../../core/icons.js';
import { html, raw, setHTML } from '../../core/safe-html.js';
import { state, messagesOf } from '../../core/state.js';
import { t } from '../../i18n/t.js';

import { reconcileKeyedChildren } from './list-diff.js';
import { findMessageRow } from './message-patch.js';
import { buildRowNode, runMediaLoaders } from './message-row.js';
import { watchUnreadDivider, stopUnreadTracking, markReadIfSeen, isAtLatest } from './unread-tracking.js';
import { getWindow, resetWindow, shiftWindow, openWindowAroundIndex, growDirection, expandWindow, windowForUpdate, setAppendPinned } from './virtual-list.js';
import { buildWindowRows } from './window-rows.js';

// Колбэк после каждой синхронизации DOM (renderMessages, новые строки при скролле/appendMessage): message-select/ возвращает класс 'selected'. Регистрируется через onRenderMessages(), чтобы не было цикла render-messages.js <-> message-select/.
let _afterRender = () => {};
export function onRenderMessages(cb){ _afterRender = cb; }

// state.messages копится хронологично, но история на диске могла быть записана не по порядку (тогда сломаются разделители дней). sort() на каждый вызов дорог, поэтому сначала O(n)-проверка, сортируем только при нарушении.
const ts = m => m?.time || 0;
function sortedByTime(list){
  // Сортировка на месте: data-idx - индекс в state.messages[chat], его читают findRow/patchMessage*/свайп; копия разводила бы индексы.
  if(list.some((m, i) => i && ts(list[i - 1]) > ts(m))) list.sort((x, y) => ts(x) - ts(y));
  return list;
}

// ---------- ОКНО ВИРТУАЛИЗАЦИИ ----------
// Индексная схема - virtual-list.js: окно растёт по краям при скролле.

let _scrollEl = null;
let _scrollScheduled = false;

// Монтирует в #messages окно сообщений [win.top..win.bottom], диффя с текущим DOM (list-diff.js). Общая точка для renderMessages()/appendMessage()/скролла. firstUnreadIdx - индекс первого непрочитанного в list (-1, если нет).
function mountWindow(el, chatJid, list, win, firstUnreadIdx){
  ensureScrollListener(el);

  const senderByKey = new Map();

  const winRows = buildWindowRows(chatJid, list, win, firstUnreadIdx);
  const rows = winRows.map(planRow => ({ key: planRow.key, build: () => buildRowNode(planRow, senderByKey) }));

  const { mounted, created } = reconcileKeyedChildren(el, rows);

  for(const planRow of winRows){
    const isNew = created.has(planRow.key);

    // Ключи стабильны (по id), а индекс при удалении меняется: переиспользованным узлам обновляем data-idx (выбор, свайп, правка, цитаты, патчи).
    if(planRow.kind === 'msg' && !isNew){
      const node = mounted.get(planRow.key);
      if(node && node.dataset.idx !== String(planRow.mIdx)) node.dataset.idx = planRow.mIdx;
    }

    if(!isNew) continue;

    _resizeObserver?.observe(mounted.get(planRow.key));

    // Строка без записи в senderByKey (служебная или повреждённая) плейсхолдеров не содержит.
    if(senderByKey.has(planRow.key)) runMediaLoaders(mounted.get(planRow.key), senderByKey.get(planRow.key));

    // Плашка «непрочитанные» только что появилась в DOM (первое открытие или возврат к ней после выпадения из буфера) - переподписываем IntersectionObserver. Переиспользованную строку не трогаем: подписка жива.
    if(planRow.kind === 'unread'){
      stopUnreadTracking();
      watchUnreadDivider(mounted.get(planRow.key), chatJid);
    }
  }

  return { mounted };
}

// Раздвижка окна в направлении dir ('up'|'down') и подрезка противоположного края - два раздельных прохода, не один mountWindow.
//
// Компенсация scrollTop: при изменении строк выше видимой области (вставка при 'up', выгрузка головы при 'down') сдвигаем el.scrollTop на разницу scrollHeight до/после. Единственное место чтения геометрии - только при реальной довставке. Строки ниже компенсации не требуют; проходы раздельны, чтобы вставка выше не смешалась в одно число с подрезкой ниже.
function growWindow(messagesEl, chatJid, list, dir){
  const up = dir === 'up';
  const { pre, win } = expandWindow(chatJid, list.length, dir);
  const firstUnreadIdx = list.findIndex(isUnread);
  const mountAbove = (target) => {
    const prevScrollHeight = messagesEl.scrollHeight;
    mountWindow(messagesEl, chatJid, list, target, firstUnreadIdx);
    const delta = messagesEl.scrollHeight - prevScrollHeight;
    if(up ? delta > 0 : delta < 0) messagesEl.scrollTop += delta;
  };
  if(up){
    mountAbove(pre);
    if(win.bottom !== pre.bottom) mountWindow(messagesEl, chatJid, list, win, firstUnreadIdx); // подрезка хвоста снизу
  }else{
    mountWindow(messagesEl, chatJid, list, pre, firstUnreadIdx);
    if(win.top !== pre.top) mountAbove(win); // выгрузка головы сверху
  }
}

// Кнопка «Новые сообщения»: есть непрочитанные, а низ чата не виден.
let _newBtn = null;
function syncNewMessagesButton(){
  const el = $('messages');
  if(!el) return;
  if(!_newBtn?.isConnected){
    const holder = document.createElement('div');
    holder.className = 'new-messages';
    _newBtn = document.createElement('button');
    _newBtn.type = 'button';
    _newBtn.addEventListener('click', scrollToLatest);
    holder.append(_newBtn);
    el.after(holder);
  }
  const chatJid = state.activeChat;
  setHTML(_newBtn, html`${raw(icon('arrow-down'))} ${t('chat.newMessages')}`);
  _newBtn.hidden = !messagesOf(chatJid).some(isUnread) || isAtLatest(chatJid);
}

function scrollToLatest(){
  const el = $('messages');
  const chatJid = state.activeChat;
  const list = messagesOf(chatJid);
  if(!el || !list.length) return;
  _stick = true;
  const win = windowForUpdate(chatJid, list.length, true);
  mountWindow(el, chatJid, list, win, list.findIndex(isUnread));
  scrollToBottom(el);
  _afterRender();
  markReadIfSeen(chatJid);
  syncNewMessagesButton();
}

// Держим список у низа, пока пользователь сам не ушёл вверх: высота растёт и после рендера (картинки, файлы, шрифты).
let _stick = true;
let _lastTop = 0;
let _resizeObserver = null;

function ensureScrollListener(el){
  if(_scrollEl === el) return;
  _scrollEl = el;
  if(typeof ResizeObserver !== 'undefined'){
    _resizeObserver = new ResizeObserver(() => { if(_stick) scrollToBottom(el); });
    _resizeObserver.observe(el); // меняется и сам список: клавиатура, плашка ответа, поле ввода
  }
  document.addEventListener('visibilitychange', () => {
    markReadIfSeen(state.activeChat);
    syncNewMessagesButton();
  });
  el.addEventListener('scroll', () => {
    // Отлипаем только при движении вверх: рост контента scrollTop не уменьшает.
    if(isNearBottom(el)) _stick = true;
    else if(el.scrollTop < _lastTop) _stick = false;
    _lastTop = el.scrollTop;
    // Прокрутка без изменения данных: growDirection (длина списка и три числа, без замеров) проверяет «у края ли», и если да - раздвигаем окно на GROW_STEP (сверх WINDOW_SIZE - с подрезкой противоположного края). Иначе ни одной DOM-операции. rAF схлопывает scroll-события до одного пересчёта на кадр.
    if(_scrollScheduled) return;
    _scrollScheduled = true;
    requestAnimationFrame(() => {
      _scrollScheduled = false;
      const messagesEl = $('messages');
      if(!messagesEl) return;
      const chatJid = state.activeChat;
      const list = messagesOf(chatJid);
      if(!list.length) return;
      const dir = growDirection(chatJid, list.length, messagesEl);
      if(dir){
        growWindow(messagesEl, chatJid, sortedByTime(list), dir);
        _afterRender();
      }
      markReadIfSeen(chatJid);
      syncNewMessagesButton();
    });
  }, {passive:true});
}

// ---------- MESSAGES ----------
// opening: чат только что открыли - тогда (и только тогда) прыгаем к первому непрочитанному.
// Полная перерисовка открытого чата: reconcile по ключам сам не заменит строки, если изменилась только настройка отображения.
export function rerenderMessages(){
  const el = $('messages');
  if(!el || !state.activeChat) return;
  el.textContent = '';
  resetWindow(state.activeChat);
  renderMessages({opening: true});
}

export function renderMessages({opening = false} = {}){
  const el = $('messages');
  if(!el) return;
  const chatJid = state.activeChat;
  const list = sortedByTime(messagesOf(chatJid));

  if(list.length === 0){
    // Пустой чат/история не загружена: очищаем и забываем окно (при новых сообщениях откроется заново).
    stopUnreadTracking();
    el.textContent = '';
    resetWindow(chatJid);
    _afterRender();
    syncNewMessagesButton();
    return;
  }

  // Снимок скролла до перестройки: новые сообщения добавляются снизу, поэтому если пользователь не был внизу, scrollTop оставляем как есть.
  const wasAtBottom = isNearBottom(el);
  const isFirstOpen = !getWindow(chatJid);

  const firstUnreadIdx = list.findIndex(isUnread);
  const hasUnread = firstUnreadIdx !== -1;
  // Отслеживать больше нечего (чат прочитан в обход markChatRead/скролла мимо плашки) - глушим прошлую подписку.
  if(!hasUnread) stopUnreadTracking();

  // opening: wasAtBottom здесь относится к прошлому чату, на него не смотрим.
  const pin = opening || isFirstOpen || wasAtBottom;
  const jump = hasUnread && (opening || isFirstOpen);
  const win = jump
    ? openWindowAroundIndex(chatJid, list.length, firstUnreadIdx)
    : windowForUpdate(chatJid, list.length, pin);

  const { mounted } = mountWindow(el, chatJid, list, win, firstUnreadIdx);

  _stick = pin && !jump;

  // Открываем чат на первом непрочитанном (как Telegram/WhatsApp), чтобы плашку не пролистали. Подписка IntersectionObserver уже сделана в mountWindow.
  if(jump) mounted.get(chatJid + '|unread')?.scrollIntoView({block:'center'});
  else if(pin) scrollToBottom(el);
  // Иначе окно открыто на прежнем месте, scrollTop не трогаем.

  _afterRender();
  syncNewMessagesButton();
}

// Догруженная старая часть треда: дописывается в начало того же массива (на него ссылаются отложенные записи).
export function prependMessages(chatJid, older){
  if(!older.length) return;
  const list = (state.messages[chatJid] ??= []);
  const recent = list.splice(0);
  for(const m of older) list.push(m);
  for(const m of recent) list.push(m);
  shiftWindow(chatJid, older.length);
  if(state.activeChat === chatJid) renderMessages();
}

// Как findMessageRow, но если строка вне окна виртуализации - перемещает окно (WINDOW_SIZE строк) вокруг mIdx, монтирует его и мгновенно прокручивает к строке. Для перехода из поиска и по цитате; null - сообщения с таким индексом нет.
export function ensureMessageRow(mIdx){
  const existing = findMessageRow(mIdx);
  if(existing) return existing;
  const el = $('messages');
  const chatJid = state.activeChat;
  if(!el || !chatJid) return null;
  const list = sortedByTime(messagesOf(chatJid));
  if(!Number.isInteger(Number(mIdx)) || !list[mIdx]) return null;
  _stick = false;
  const win = openWindowAroundIndex(chatJid, list.length, Number(mIdx));
  mountWindow(el, chatJid, list, win, list.findIndex(isUnread));
  const row = findMessageRow(mIdx);
  if(row) row.scrollIntoView({block: 'center'});
  _afterRender();
  return row;
}

// Дописывает сообщения в конец. newIdx - индекс сообщения, из-за которого вызвали (state.messages[активный чат]); нужен только как защита от вызова до push, окно пересчитывается по всему списку.
// mountWindow строит план по актуальному state.messages, а keyed-diff (list-diff.js) сам находит и дорисовывает недостающий хвост, поэтому откат на renderMessages() не нужен ни при каком newIdx (раньше параллельные OMEMO-расшифровки с push не по порядку вызывали лишний полный рендер).
// Пачка входящих (офлайн-сообщения) отрисовывается одним проходом на кадр.
let _pendingAppend = null; // {chatJid, pin}

export function appendMessage(newIdx){
  const el = $('messages');
  if(!el) return;
  const chatJid = state.activeChat;
  const msg = messagesOf(chatJid)[newIdx];
  if(!msg) return; // нечего дорисовывать - защита от вызова до push

  // Своё отправленное с этого устройства всегда показываем; иначе прокручиваем, только если были внизу.
  const own = !!(msg.out && !msg.synced && !msg.call);
  if(_pendingAppend?.chatJid === chatJid){
    if(own){ _pendingAppend.pin = true; setAppendPinned(chatJid); }
    return;
  }
  _pendingAppend = { chatJid, pin: own || isNearBottom(el) };
  setAppendPinned(_pendingAppend.pin ? chatJid : null);
  requestAnimationFrame(flushAppend);
}

function flushAppend(){
  const pending = _pendingAppend;
  _pendingAppend = null;
  setAppendPinned(null);
  const el = $('messages');
  if(!pending || !el || state.activeChat !== pending.chatJid) return;
  const { chatJid, pin } = pending;
  const list = sortedByTime(messagesOf(chatJid));
  if(!list.length) return;
  const win = windowForUpdate(chatJid, list.length, pin);

  // Не внизу, но близко к концу окна: событий scroll может не быть, поэтому дорисовываем хвост сразу.
  const distanceToBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
  if(!pin && win.bottom < list.length - 1 && distanceToBottom < 600){
    growWindow(el, chatJid, list, 'down');
  }else{
    mountWindow(el, chatJid, list, win, list.findIndex(isUnread));
  }

  _stick = pin;
  if(pin) scrollToBottom(el);

  _afterRender();
  markReadIfSeen(chatJid);
  syncNewMessagesButton();
}
