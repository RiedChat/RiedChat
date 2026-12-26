import { $ } from '../../core/dom-utils.js';
import { mountTemplate } from '../../core/mount-template.js';

import overlayHtml from './call-overlay.html?raw';
import { renderCallBanner } from './call-view.js';
import { handleCallSignal } from './incoming-signal.js';
import { wireCall } from './wire-call.js';
import './call.css';

export function init(api){
  mountTemplate(overlayHtml, $('toast'));
  wireCall();
  api.provide('callSignal', handleCallSignal);
  api.provide('chatOpened', renderCallBanner);
  $('call-start-video-btn').hidden = false;
  $('call-start-audio-btn').hidden = false;
  // Чат мог открыться раньше, чем загрузился модуль.
  renderCallBanner();
}
