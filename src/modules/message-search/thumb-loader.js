// ============ modules/message-search/thumb-loader.js ============
// Ленивая расшифровка фото при попадании в область видимости.
import { $ } from '../../core/dom-utils.js';
import { hasModule } from '../../core/modules.js';
import { html, setHTML } from '../../core/safe-html.js';
import { textMode } from '../../features/text-mode.js';
import { t } from '../../i18n/t.js';
import { media } from '../../net/media.js';
import { embeddedThumb } from '../../ui/chat-view/media-traits.js';

import { thumbFallbackHtml } from './format.js';

let thumbObserver = null;

// Скачивает и расшифровывает (для обычной https-картинки - берёт исходный URL) и заменяет плейсхолдер превью.
async function loadThumb(host, info, senderJid){
  if(textMode.load()){ setHTML(host, thumbFallbackHtml(info)); return; }
  if(!hasModule(info.kind === 'image' ? 'images' : 'video')){ setHTML(host, thumbFallbackHtml(info)); return; }
  // Видео ради превью не расшифровываем: берём кадр из ссылки.
  if(info.kind !== 'image'){
    const thumb = embeddedThumb('video', info.url);
    if(thumb) setHTML(host, html`<img src="${thumb}">`);
    else setHTML(host, thumbFallbackHtml(info));
    return;
  }
  try{
    const blobUrl = info.encrypted
      ? (await media.decrypt(info.url, null, senderJid)).blobUrl
      : info.url;
    if(!blobUrl) throw new Error(t('search.decryptFailed'));
    if(!document.body.contains(host)) return; // список перерисован/модалка закрыта
    setHTML(host, html`<img src="${blobUrl}" loading="lazy">`);
  }catch{
    if(document.body.contains(host)) setHTML(host, thumbFallbackHtml(info));
  }
}

export function observeThumb(host, info, senderJid){
  if(!thumbObserver){
    thumbObserver = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if(!entry.isIntersecting) return;
        thumbObserver.unobserve(entry.target);
        loadThumb(entry.target, entry.target.__mediaInfo, entry.target.__senderJid);
      });
    }, { root: $('search-results'), rootMargin: '150px' });
  }
  host.__mediaInfo = info;
  host.__senderJid = senderJid;
  thumbObserver.observe(host);
}

export function resetThumbObserver(){
  if(thumbObserver) thumbObserver.disconnect();
}
