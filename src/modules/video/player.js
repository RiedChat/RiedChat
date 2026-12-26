// ===================== modules/video/player.js =====================
import { icon } from '../../core/icons.js';
import { hasModule } from '../../core/modules.js';
import { html, raw, setHTML } from '../../core/safe-html.js';
import { t } from '../../i18n/t.js';
import { videoBoxClass } from '../../ui/chat-view/media-placeholder.js';
import { mediaTraits } from '../../ui/chat-view/media-traits.js';
import { applyVideoPoster } from '../../ui/chat-view/video-poster/index.js';

// Видео. Кружок - круглый плеер без рамки 16:9, с кнопкой «на весь экран» (.media-expand-btn). Определяем по ссылке (isVideoNote), а не по .bubble.video-note: кружок с цитатой рендерится текстовым пузырём.
// Обычное видео - рамка 16:9 через padding-top (aspect-ratio не везде в старых WebView), object-fit:cover. preload="auto": файл уже скачан, а "metadata" во многих браузерах не декодирует кадр до Play.
export function renderVideo(host, blobUrl, aesgcmUrl){
  const { isNote: isNoteVideo } = mediaTraits(aesgcmUrl, 'video');
  const expandBtn = hasModule('media-viewer')
    ? html`<button type="button" class="media-expand-btn" title="${t('media.openFullscreen')}">${raw(icon('expand'))}</button>`
    : '';
  setHTML(host, html`<div class="${videoBoxClass(isNoteVideo)}"><video src="${blobUrl}#t=0.001" controls preload="auto" playsinline${raw(isNoteVideo ? ' loop' : '')}></video>${expandBtn}</div>`);
  // Превью: встроенное в ссылку (thumb-codec.js, upload.js; для кружков - с канваса записи, modules/video-note/recording-stop.js). Без него браузер сам показывает кадр благодаря #t=0.001 в src.
  applyVideoPoster(host.querySelector('video'), aesgcmUrl);
}
