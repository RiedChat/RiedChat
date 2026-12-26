// Вставляет разметку модуля перед anchor и переводит её (data-i18n*): applyDom() из main.js проходит только по статике index.html.
import { applyDom } from '../i18n/t.js';

export function mountTemplate(markup, anchor){
  const tpl = document.createElement('template');
  tpl.innerHTML = markup;
  applyDom(tpl.content);
  anchor.before(tpl.content);
}
