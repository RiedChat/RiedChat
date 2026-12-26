// ===================== ui/chat-view/row-dom.js =====================
// Строка сообщения в ленте: событие -> строка, строка -> сообщение. Общее для модулей message-select, message-edit, message-swipe.
import { state, activeMessages } from '../../core/state.js';

// Элементы, с которых свайп не стартует. setPointerCapture берётся не на pointerdown, а когда ось определена как горизонтальная (onPointerMove), поэтому остались только мелкие controls, где ожидание движения съело бы первый тап (play/pause, «на весь экран»). 'a' и 'video' убраны: они занимают всю площадь медиа-вложения и блокировали свайп прямо на медиа (riedchat bug report, п.2).
export const INTERACTIVE_SEL = '.voice-play, .track-play, .track-avatar.has-cover, .track-download, .track-bar, ' +
  '.media-expand-btn, .video-tap-load, button, input, textarea';

// То же для свайпа, но без .video-tap-load: незагруженная плашка (видео, кружок, фото) занимает всю площадь
// вложения, и свайп по превью не начинался. Обычный тап по плашке по-прежнему загружает файл.
export const SWIPE_BLOCK_SEL = INTERACTIVE_SEL.replace('.video-tap-load, ', '');

// Строка сообщения (.msg-row), где произошло событие, или null.
export const rowOf = (e) => e.target.closest?.('.msg-row') ?? null;

// Событие от интерактивного элемента (плеер/ссылка/кнопка) - жест не запускаем. extraSel - доп. селекторы через запятую, например ".quote-block".
export const isInteractive = (e, extraSel) =>
  !!e.target.closest?.([INTERACTIVE_SEL, extraSel].filter(Boolean).join(', '));

const rowMessage = (row) => activeMessages()[Number(row.dataset.idx)] ?? null;

export const msgIdByRow = (row) => rowMessage(row)?.id || null;

// В режиме выбора тап/свайп только выбирает строку (без правки и цитаты) - отдаём null.
export function msgByRow(row){
  return state.selecting ? null : rowMessage(row);
}
