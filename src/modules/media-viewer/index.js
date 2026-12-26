import { $ } from '../../core/dom-utils.js';
import { mountTemplate } from '../../core/mount-template.js';

import viewerHtml from './media-viewer.html?raw';
import { viewImage, wireMediaViewer } from './media-viewer.js';
import './media-viewer.css';

export function init(api){
  // Сразу после #vault-modal: оверлей звонка с тем же z-index должен оказаться позже в DOM.
  mountTemplate(viewerHtml, $('vault-modal').nextElementSibling);
  wireMediaViewer();
  api.provide('viewImage', viewImage);
}
