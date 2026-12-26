// ============ ui/chat-view/media-loader/encrypted-media.js ============
// Скачивает и расшифровывает aesgcm://, подменяет плейсхолдер на <img>/<video>/<audio> с blob-URL (или ссылкой-фолбэком при ошибке).
import { playQuietly } from '../../../core/dom-utils.js';
import { icon } from '../../../core/icons.js';
import { loadModules, hasHook, runHook } from '../../../core/modules.js';
import { html, raw, setHTML } from '../../../core/safe-html.js';
import { autoload } from '../../../features/autoload-settings.js';
import { t } from '../../../i18n/t.js';
import { fileNameOf, kindOf, extOf, categoryOf } from '../../../net/media/mime-kind.js';
import { media } from '../../../net/media.js';
import { loadingHtml, loadingPercentText, deferredFrameHtml, TAP_LOAD_CLASS, ICON_LOADING, BLANK_LINK_ATTRS } from '../media-placeholder.js';
import { describeMedia } from '../media-traits.js';

import { deferUntilTap, decryptInto } from './defer-until-tap.js';

const GUESSED_EXT = { image: '.jpg', video: '.mp4', audio: '.mp3' };
// Хук модуля по виду вложения. Нет модуля - вложение показывается как файл для скачивания.
const RENDER_HOOKS = { image: 'renderImage', video: 'renderVideo', audio: 'audioPlayer' };

// Подмена плейсхолдера результатом (или фолбэком при ошибке).
function renderDecrypted(host, entry, { aesgcmUrl, isMediaOnly, bubble }){
  if(entry.status === 'error'){
    if(isMediaOnly) host.classList.add('media-frame-error'); // фолбэку нужны свои отступы
    setHTML(host, html`<a href="${aesgcmUrl}" ${BLANK_LINK_ATTRS}>${raw(icon('paper-clip'))} ${t('media.decryptFailed')}</a>`);
    if(bubble){ bubble.dataset.kind = 'text'; delete bubble.dataset.downloadUrl; delete bubble.dataset.downloadName; }
    return;
  }
  const { blobUrl, kind } = entry;
  // Имя файла - из ссылки (fileNameOf режет хвост с ключом), а не из blob-URL.
  const downloadName = fileNameOf(aesgcmUrl) || (kind + (GUESSED_EXT[kind] || ''));
  if(bubble){
    bubble.dataset.kind = kind;
    bubble.dataset.downloadUrl = blobUrl;
    bubble.dataset.downloadName = downloadName;
  }
  if(hasHook(RENDER_HOOKS[kind])){
    runHook(RENDER_HOOKS[kind], host, blobUrl, aesgcmUrl);
  } else {
    if(isMediaOnly) host.classList.add('media-frame-file');
    // download="${downloadName}" обязателен: иначе браузер подставит blob-идентификатор. То же имя показываем в превью-ссылке.
    setHTML(host, html`<a href="${blobUrl}" ${BLANK_LINK_ATTRS} download="${downloadName}" class="file-download-link">${raw(icon('paper-clip'))} <span class="file-download-name">${downloadName}</span></a>`);
  }
}

// Единственное расшифрованное видео: {host, url, senderJid}.
let activeVideo = null;

// Выгружает предыдущее видео из памяти и возвращает на его место превью.
function releaseActiveVideo(){
  if(!activeVideo) return;
  const { host, url, senderJid } = activeVideo;
  activeVideo = null;
  const video = host.querySelector('video');
  if(video){
    video.pause();
    video.removeAttribute('src');
    video.load();
  }
  media.release(url);
  if(!host.isConnected) return;
  const isFrame = host.classList.contains('media-frame');
  const bubble = isFrame ? host.closest('.bubble') : null;
  if(bubble){ delete bubble.dataset.downloadUrl; delete bubble.dataset.downloadName; }
  host.classList.add(TAP_LOAD_CLASS);
  setHTML(host, deferredFrameHtml({ ...describeMedia(url, { kind: 'video' }), tag: isFrame ? 'div' : 'span' }));
  loadDeferredMedia(host, url, true, senderJid);
}

async function loadEncryptedMedia(host, aesgcmUrl, senderJid, isVideo){
  const updateProgressText = (pct) => {
    if(!host.isConnected) return; // сообщение перерисовано/удалено
    const loadingSpan = host.querySelector('.media-loading');
    if(loadingSpan) setHTML(loadingSpan, html`${raw(ICON_LOADING)} ${loadingPercentText(pct)}`);
  };
  const entry = await decryptInto(host, aesgcmUrl, updateProgressText, senderJid);
  if(!entry || entry.released) return; // сообщение перерисовано/удалено или видео уже выгружено
  await loadModules();
  if(!host.isConnected || entry.released) return;
  const isMediaOnly = host.classList.contains('media-frame');
  // data-kind/data-download-* нужны свайпу (message-swipe/wire.js): копировать текст или скачивать файл. Только для isMediaOnly; для вложения среди текста свайп копирует текст.
  const bubble = isMediaOnly ? host.closest('.bubble') : null;

  renderDecrypted(host, entry, { aesgcmUrl, isMediaOnly, bubble });
  const video = isVideo ? host.querySelector('video') : null;
  if(video) playQuietly(video);
}

// Видео и кружки: всегда только превью до нажатия, расшифровано не больше одного.
// Аудио и файлы - по настройке автозагрузки; уже скачанное (IndexedDB) deferUntilTap грузит сразу.
export function loadDeferredMedia(host, aesgcmUrl, holdOff, senderJid){
  const isVideo = kindOf(extOf(aesgcmUrl)) === 'video';
  deferUntilTap(host, {
    holdOff: isVideo || holdOff,
    cachedUrl: isVideo ? null : aesgcmUrl,
    onTap: () => {
      if(isVideo){
        releaseActiveVideo();
        activeVideo = { host, url: aesgcmUrl, senderJid };
      }
      setHTML(host, loadingHtml(null, loadingPercentText(0)));
    },
    start: () => loadEncryptedMedia(host, aesgcmUrl, senderJid, isVideo),
  });
  // Галочка «не загружать» выключена (или видео своё): заранее скачиваем на диск, без показа.
  if(isVideo && (host.closest('.msg-row.out') || autoload[categoryOf('video', aesgcmUrl)]?.load())){
    media.prefetch(aesgcmUrl, senderJid, () => host.isConnected);
  }
}
