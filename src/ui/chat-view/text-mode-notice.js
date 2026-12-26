// ===================== ui/chat-view/text-mode-notice.js =====================
// Строка «ник отправил(а) стикер» вместо вложения в текстовом режиме.
import { contactName } from '../../core/dom-utils.js';
import { html } from '../../core/safe-html.js';
import { state } from '../../core/state.js';
import { textMode } from '../../features/text-mode.js';
import { t } from '../../i18n/t.js';
import { categoryOf } from '../../net/media/mime-kind.js';

const WHAT_KEYS = {
  audio: 'textMode.audio',
  file: 'textMode.file',
  image: 'textMode.image',
  video: 'textMode.video',
  videonote: 'textMode.videonote',
  sticker: 'textMode.sticker',
  stickerpack: 'textMode.stickerpack',
};

// null - режим выключен или вид вложения не перечислен: рисуем как обычно.
export function textModeNotice(kind, url, out){
  if(!textMode.load()) return null;
  const key = WHAT_KEYS[categoryOf(kind, url)];
  if(!key) return null;
  const what = t(key);
  const text = out ? t('textMode.sentByYou', { what }) : t('textMode.sentBy', { name: contactName(state.activeChat), what });
  return html`<span class="text-mode-notice"><span class="text-mode-tag">${t('textMode.tag')}</span> ${text}</span>`;
}
