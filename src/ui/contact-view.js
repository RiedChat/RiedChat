// ===================== ui/contact-view.js =====================
// Аватар контакта для шапки чата, ростера и экрана звонка.
import { avatarSrc } from '../core/avatar-src.js';
import { initials } from '../core/dom-utils.js';
import { html } from '../core/safe-html.js';

// c.avatarUrl - недоверенный data:-URL из vCard (net/vcard.js), подставляется только через html`` (экранирует).
export const contactAvatarHtml = (c, jid) => c?.avatarUrl
  ? html`<img src="${avatarSrc(c.avatarUrl)}" alt="">`
  : html`${initials(jid)}`;
