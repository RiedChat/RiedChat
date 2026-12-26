// ===================== modules/voice/player/mount.js =====================
// Точка входа: строит плеер голосового/аудио: waveform-player.js (запись с микрофона) или track-player.js (аудиофайл и музыка).
import { createLruMemo } from '../../../core/lru-map.js';
import { setHTML } from '../../../core/safe-html.js';
import { parseAesgcmFragment } from '../../../net/media/mime-kind.js';
import { loadingHtml } from '../../../ui/chat-view/media-placeholder.js';

import { parseAudioTags } from './audio-tags.js';
import { mountTrackPlayer } from './track-player.js';
import { mountWaveformPlayer } from './waveform-player.js';

// Кэш fetch+ID3-разбора по blobUrl. blobUrl стабилен для вложения между перерисовками (net/media.js кэширует расшифрованный файл по aesgcmUrl), а render-messages.js монтирует плеер заново при возврате строки в окно или пересоздании diff-ом. Без кэша каждый такой ремонт делал fetch(blobUrl) + arrayBuffer() + parseId3().
// Хранит целые arrayBuffer - самый тяжёлый из трёх кэшей (_posterCache/_peaksCache), поэтому лимит меньше (core/lru-map.js).
const _prepared = createLruMemo(100); // blobUrl -> Promise<{arrayBuffer, tags}>

async function prepare(blobUrl){
  let arrayBuffer = null;
  try{
    const resp = await fetch(blobUrl);
    arrayBuffer = await resp.arrayBuffer();
  }catch{ /* переживём: просто не будет тегов/волны */ }
  const tags = arrayBuffer ? parseAudioTags(arrayBuffer) : null;
  return { arrayBuffer, tags };
}

const prepareOnce = blobUrl => _prepared(blobUrl, () => prepare(blobUrl));

// Имя, под которым recorder.js отправляет голосовые: его не показываем.
const RECORDED_VOICE_RE = /^voice-\d+\.\w+$/;

// Имя файла есть только в хвосте ';n=' ссылки; имя из URL сервера не показываем.
function fileNameFrom(url){
  const hashIdx = String(url || '').indexOf('#');
  return hashIdx === -1 ? '' : parseAesgcmFragment(url.slice(hashIdx + 1)).name || '';
}

// host - контейнер (.media-frame или .media-embed), blobUrl - расшифрованный файл, url - ссылка из сообщения.
export async function mountVoicePlayer(host, blobUrl, url){
  setHTML(host, loadingHtml());

  const { arrayBuffer, tags } = await prepareOnce(blobUrl);
  const name = fileNameFrom(url);
  const fileName = RECORDED_VOICE_RE.test(name) ? '' : name;

  if(tags || fileName){
    mountTrackPlayer(host, blobUrl, tags || {}, fileName);
  } else {
    mountWaveformPlayer(host, blobUrl, arrayBuffer);
  }
}
