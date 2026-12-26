import { $ } from '../../core/dom-utils.js';

import { wireFileUpload } from './file-upload.js';

export function init(){
  wireFileUpload();
  $('attach-btn').hidden = false;
}
