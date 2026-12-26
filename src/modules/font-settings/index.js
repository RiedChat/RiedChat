import { $ } from '../../core/dom-utils.js';

import { wireFontSettings } from './wire.js';
import './font-settings.css';

export function init(){
  wireFontSettings();
  $('font-family-field').hidden = false;
  $('font-size-field').hidden = false;
}
