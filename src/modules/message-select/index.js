import { $ } from '../../core/dom-utils.js';

import { wireMessageSelect } from './long-press.js';
import './message-select.css';

export function init(){
  wireMessageSelect();
  // Без модуля его CSS не собирается, поэтому панель скрыта атрибутом hidden.
  $('select-bar').hidden = false;
}
