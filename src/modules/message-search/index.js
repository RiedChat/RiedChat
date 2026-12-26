import { $ } from '../../core/dom-utils.js';
import { mountTemplate } from '../../core/mount-template.js';

import { wireMessageSearch } from './message-search.js';
import modalHtml from './search-modal.html?raw';
import './message-search.css';

export function init(){
  mountTemplate(modalHtml, $('toast'));
  wireMessageSearch();
  $('chat-search-btn').hidden = false;
}
