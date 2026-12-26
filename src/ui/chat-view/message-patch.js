// ===================== ui/chat-view/message-patch.js =====================
// Точечные патчи смонтированной строки по data-idx, без синхронизации окна: галочка «прочитано», правка сообщения.
// Если строка вне окна виртуализации - ничего не делают: её отрисует следующий проход.
import { $ } from '../../core/dom-utils.js';
import { setHTML } from '../../core/safe-html.js';
import { activeMessages } from '../../core/state.js';

import { ticksHtml } from './bubble-renderers.js';
import { renderMessageContent, runMediaLoaders } from './message-row.js';

// Смонтированная строка по data-idx; null, если её нет в DOM (вне окна). Общая точка для патчей, поиска по чату и перехода по цитате.
export function findMessageRow(mIdx){
  return $('messages')?.querySelector('.msg-row[data-idx="' + mIdx + '"]') || null;
}

// Строка и сообщение из state.messages[активный чат]; null, если нет строки или сообщения.
function findRow(mIdx){
  const row = findMessageRow(mIdx);
  const m = activeMessages()[mIdx];
  return row && m ? { row, m } : null;
}

// Обновляет только галочки (XEP-0333 <displayed/>) нашего исходящего по индексу в state.messages[активный чат].
export function patchMessageTicks(mIdx){
  const found = findRow(mIdx);
  // Нет строки (вне окна) или .ticks (у входящих галочек нет) - не критично. Пустой ticksHtml убирает элемент.
  const ticksEl = found?.row.querySelector('.ticks');
  if(ticksEl) ticksEl.outerHTML = String(ticksHtml(found.m));
}

// Перерисовывает содержимое одной строки (правка, XEP-0308) без пересоздания строки и соседей.
export function patchMessageBody(mIdx){
  const found = findRow(mIdx);
  if(!found) return; // строка не смонтирована (вне окна) - не критично
  const { row, m } = found;
  const rendered = renderMessageContent(m);
  setHTML(row, rendered.html);
  runMediaLoaders(row, rendered.senderJid);
}
