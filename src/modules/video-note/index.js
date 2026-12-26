import { $ } from '../../core/dom-utils.js';
import { mountTemplate } from '../../core/mount-template.js';

import modalHtml from './video-note.html?raw';
import { startVideoNoteRecording, wireVideoNote } from './video-note.js';
import './video-note.css';

export function init(api){
  mountTemplate(modalHtml, $('add-modal'));
  wireVideoNote();
  api.provide('openVideoNote', startVideoNoteRecording);
}
