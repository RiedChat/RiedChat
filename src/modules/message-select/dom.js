// ============== modules/message-select/dom.js ==============
// Операции с DOM: счётчик, класс "selected" на строках.
import { $ } from '../../core/dom-utils.js';
import { state } from '../../core/state.js';
import { t } from '../../i18n/t.js';
import { msgIdByRow } from '../../ui/chat-view/row-dom.js';

export function setBarCount(){
  const count = state.selecting?.size ?? 0;
  const countEl = $('select-bar-count');
  const delBtn = $('select-bar-delete');
  if(countEl) countEl.textContent = t('select.countLabel', { count });
  if(delBtn) delBtn.disabled = count === 0;
}

// Проставляет "selected" по state.selecting: при тапе (точечно) и после renderMessages() (onRenderMessages в message-select/long-press.js).
export function applySelectionClasses(){
  $('messages')?.querySelectorAll('.msg-row').forEach(row => {
    row.classList.toggle('selected', !!state.selecting?.has(msgIdByRow(row)));
  });
}
