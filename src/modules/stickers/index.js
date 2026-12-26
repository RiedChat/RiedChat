import { $ } from '../../core/dom-utils.js';
import { mountTemplate } from '../../core/mount-template.js';

import newPackHtml from './new-pack-modal.html?raw';
import { loadStickerPackCard } from './pack-card.js';
import { wirePanelEvents } from './panel-events.js';
import panelHtml from './sticker-panel.html?raw';
import './stickers.css';

export function init(api){
  mountTemplate(panelHtml, $('composer-text'));
  mountTemplate(newPackHtml, $('fp-modal'));
  wirePanelEvents();
  api.provide('stickerPack', loadStickerPackCard);
  $('sticker-btn').hidden = false;
}
