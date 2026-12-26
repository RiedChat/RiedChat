// ===================== ui/media-labels.js =====================
// Подписи и иконки видов вложений: лента, плашка ответа, ростер, поиск, переход по цитате.
import { icon } from '../core/icons.js';
import { html, raw } from '../core/safe-html.js';
import { t, tAll } from '../i18n/t.js';
import { categoryOf } from '../net/media/mime-kind.js';

// Вид вложения -> [i18n-ключ подписи, id svg-иконки]. Подписи собираются при каждом вызове: метка цитаты уходит в тело на языке отправителя (kindFromLabel).
const KINDS = {
  image: ['media.kindImage', 'photo'],
  video: ['media.kindVideo', 'camera'],
  audio: ['media.kindAudio', 'microphone'],
  file: ['media.kindFile', 'paper-clip'],
  stickerpack: ['media.kindStickerpack', 'gift'],
  sticker: ['media.kindSticker', 'smile'],
  videonote: ['media.kindVideoNote', 'camera-photo'],
};

// Виды, для которых цитата хранит в теле метку/ссылку вместо текста.
const QUOTE_KINDS = ['image', 'video', 'audio', 'file', 'stickerpack'];
export const isMediaKind = (kind) => QUOTE_KINDS.includes(kind);

const entryOf = (kind, category = kind) => KINDS[category] || KINDS[kind] || KINDS.file;

// i18n-ключ подписи по kind/category (category приоритетнее: у стикера и кружка своя подпись). Общий для mediaLabel и modules/message-search/format.js (svg).
export const mediaKindKey = (kind, category) => entryOf(kind, category)[0];

// id svg-иконки по kind/category (поиск по чату).
export const mediaKindSymbol = (kind, category) => entryOf(kind, category)[1];

// Стикеры и кружки (modules/stickers/*, video-note.js) уходят как обычное image-/video-вложение, но в ростере (ui/roster.js),
// цитате (ui/chat-view/message-body-html.js) и поиске (modules/message-search/message-search.js) подписываются иначе.
// Определяем по маркеру в имени файла (net/media/mime-kind.js:categoryOf), метка подменяется здесь для всех трёх мест.
export function mediaLabel(kind, url){
  const [key, symbol] = entryOf(categoryOf(kind, url));
  return html`${raw(icon(symbol))} ${t(key)}`;
}

// Значок в начале текста из старой истории или от клиента прежней версии.
const LEGACY_PREFIX_RE = /^\p{Extended_Pictographic}\uFE0F? /u;
export const stripLegacyPrefix = (text) => text.replace(LEGACY_PREFIX_RE, '');

// Текст лога звонка (или цитата на него) без старого префикса.
const CALL_KEYS = ['ended', 'cancelled', 'declined', 'missed', 'busy'].map(k => 'call.log.' + k);
const isCallLabel = (text) => CALL_KEYS.some(key => tAll(key).some(label => text === label || text.startsWith(label + ' · ')));

// Старая медиа-цитата или лог звонка -> тот же текст с svg.
export function labelHtml(text){
  const kind = kindFromLabel(text);
  if(kind) return mediaLabel(kind, '');
  const plain = stripLegacyPrefix(text);
  return isCallLabel(plain) ? callHtml(plain) : text;
}

export const callHtml = (text) => html`${raw(icon('call'))} ${stripLegacyPrefix(text)}`;

// Метка из тела старой цитаты (значок + 'Фото' / 'Photo') -> kind или null. Проверяем все локали: метка приходит на языке отправителя.
export function kindFromLabel(text){
  if(!LEGACY_PREFIX_RE.test(text)) return null;
  const plain = stripLegacyPrefix(text);
  return QUOTE_KINDS.find(kind => tAll(KINDS[kind][0]).includes(plain)) || null;
}
