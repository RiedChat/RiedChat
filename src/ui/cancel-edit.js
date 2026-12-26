// ===================== ui/cancel-edit.js =====================
// Выход из режима редактирования. Сам режим включает modules/message-edit.
import { $, fireInput } from '../core/dom-utils.js';
import { state } from '../core/state.js';

import { renderReplyBar } from './chat-head.js';

// Отменяет редактирование и очищает поле; вызывается кликом по плашке (features/composer.js:wireComposer) и при смене чата.
export function cancelEdit(){
  if(!state.editing) return;
  state.editing = null;
  renderReplyBar();
  const input = $('msg-input');
  if(input){
    input.value = '';
    fireInput(input);
  }
}
