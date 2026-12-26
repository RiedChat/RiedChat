// ===================== modules/message-swipe/wire.js =====================
// Свайп по сообщению (как в Telegram):
// - справа налево: цитировать (плашка "Ответ ..." над полем; текст цитаты идёт в начало сообщения - buildQuotedBody в net/messaging/outgoing/compose.js, рендер в ui/chat-view/render-messages.js);
// - слева направо: копировать текст, для медиа - скачать файл.
// Механика жеста (Pointer Events, transform, hint-иконки) - modules/message-swipe/gesture.js.
// Соседние модули: quote.js (startReply), copy-download.js (swipeAction).
import { $ } from '../../core/dom-utils.js';
import { msgByRow } from '../../ui/chat-view/row-dom.js';

import { swipeAction } from './copy-download.js';
import { wireSwipeGesture } from './gesture.js';
import { startReply } from './quote.js';
import { loadSwipeReversed, loadBidiQuote } from './settings.js';

export function wireMessageSwipe(){
  const el = $('messages');
  if(!el) return;

  // Направление задаётся в модалке профиля (modules/message-swipe/settings.js); по умолчанию как в Telegram: справа налево - цитата, слева направо - копировать/скачать.
  // Реверс меняет стороны (глиф и колбэк). loadSwipeReversed() читается на каждый жест, поэтому настройка применяется без перезагрузки.
  const actionGlyph = (row) => {
    const bubble = row.querySelector('.bubble');
    const kind = bubble?.dataset.kind;
    return (kind && kind !== 'text') ? 'download' : 'copy';
  };

  // Двунаправленная цитата (modules/message-swipe/settings.js:loadBidiQuote) приоритетнее реверса: оба свайпа - startReply, копирование/скачивание недоступно.
  const replyOn = (side) => loadBidiQuote() || (side === 'left') !== loadSwipeReversed();
  const glyph = (side) => (row) => replyOn(side) ? 'reply' : actionGlyph(row);
  const run = (side) => (item, bubble) => (replyOn(side) ? startReply : swipeAction)(item, bubble);
  wireSwipeGesture(el, '.msg-row', {
    getItem: msgByRow,
    leftHintGlyph: glyph('left'),
    rightHintGlyph: glyph('right'),
    onSwipeLeft: run('left'),
    onSwipeRight: run('right'),
  });
}
