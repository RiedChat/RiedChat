import { $ } from '../../core/dom-utils.js';

import { swipeToggles } from './settings.js';
import { wireMessageSwipe } from './wire.js';
import './message-swipe.css';

export function init(){
  wireMessageSwipe();
  $('my-avatar-btn').addEventListener('click', () => swipeToggles.forEach(s => s.openInModal()));
  $('profile-save').addEventListener('click', () => swipeToggles.forEach(s => s.commit()));
  $('swipe-reversed-field').hidden = false;
  $('swipe-bidi-quote-field').hidden = false;
}
