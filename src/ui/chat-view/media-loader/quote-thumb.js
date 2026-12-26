// ============= ui/chat-view/media-loader/quote-thumb.js =============
import { html, setHTML } from '../../../core/safe-html.js';

import { deferUntilTap, decryptInto } from './defer-until-tap.js';

// Миниатюра медиа внутри цитаты (message-body-html.js:quoteThumb). Тот же media.decrypt() и in-memory кэш, что у loadEncryptedMedia, - без повторной загрузки. Без прогресса, плеера и плашки: только картинка (видео в цитате - статичное превью, message-body-html.js).
async function loadQuoteThumb(host, aesgcmUrl, senderJid){
  const entry = await decryptInto(host, aesgcmUrl, null, senderJid);
  if(!entry) return; // сообщение перерисовано/удалено
  if(entry.status === 'error'){
    // При ошибке молча прячем миниатюру: текстовая метка цитаты остаётся, заглушка с ошибкой была бы слишком заметна.
    host.remove();
    return;
  }
  const {blobUrl, kind: realKind} = entry;
  if(realKind === 'image'){
    setHTML(host, html`<img src="${blobUrl}">`);
  } else {
    host.remove();
  }
}

// Миниатюра в цитате с учётом автозагрузки: при holdOff - клик вместо немедленной расшифровки, как в loadDeferredMedia.
export function loadQuoteThumbOrDefer(host, aesgcmUrl, senderJid, holdOff){
  deferUntilTap(host, {
    holdOff,
    cachedUrl: aesgcmUrl,
    start: () => loadQuoteThumb(host, aesgcmUrl, senderJid),
  });
}
