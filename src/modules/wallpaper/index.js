import { $ } from '../../core/dom-utils.js';

import { openInModal, commit, renderThemeSlots, wireModal } from './modal.js';
import { applyWallpaper } from './render.js';
import { loadWallpapers } from './storage.js';
import './wallpaper.css';

export function init(api){
  wireModal();
  $('my-avatar-btn').addEventListener('click', openInModal);
  $('profile-save').addEventListener('click', commit);
  const restore = () => loadWallpapers().then(applyWallpaper);
  api.provide('loggedIn', restore);
  window.addEventListener('riedchat:theme', () => {
    applyWallpaper();
    renderThemeSlots();
  });
  $('wallpaper-field').hidden = false;
  // Вход мог завершиться раньше, чем загрузился модуль.
  restore();
}
