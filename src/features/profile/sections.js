// ===================== features/profile/sections.js =====================
// Разделы модалки настроек: список разделов <-> одна открытая страница. «Сохранить» общая, переходы выбор не сбрасывают.
import { $ } from '../../core/dom-utils.js';

const pages = () => document.querySelectorAll('#profile-modal .settings-page');

// key - data-page раздела; null - список разделов.
export function showSection(key){
  let title = 'Настройки';
  pages().forEach(page => { page.hidden = page.dataset.page !== key; });
  if(key) title = document.querySelector(`#settings-menu [data-section="${key}"] .settings-item-title`).textContent;
  $('settings-title').textContent = title;
  $('settings-menu').hidden = !!key;
  $('settings-back').hidden = !key;
}

export function wireSections(){
  $('settings-menu').addEventListener('click', (e) => {
    const item = e.target.closest('[data-section]');
    if(item) showSection(item.dataset.section);
  });
  $('settings-back').addEventListener('click', () => showSection(null));
}
