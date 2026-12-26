// ===================== features/profile/avatar.js =====================
// Кнопка своего аватара, превью в модалке и незакоммиченный выбор/удаление фото (сохранение - features/profile/modal.js).
import { avatarSrc } from '../../core/avatar-src.js';
import { $, initials, toast } from '../../core/dom-utils.js';
import { readFileAsDataUrl, resizeImageToJpegDataUrl, dataUrlOf } from '../../core/image-utils.js';
import { stripJpegMetadata } from '../../core/jpeg-metadata.js';
import { createPendingImage, wirePendingImagePicker } from '../../core/pending-image.js';
import { html, setHTML } from '../../core/safe-html.js';
import { state } from '../../core/state.js';
import { t } from '../../i18n/t.js';
import { profileStore } from '../../net/vcard-storage.js';

// Картинка уходит в vCard без сжатия. В base64 она на треть больше: серверу нужен лимит станзы от 15 МБ.
const MAX_AVATAR_BYTES = 10 * 1024 * 1024;
const AS_IS = ['image/gif', 'image/png', 'image/webp'];

export async function processAvatarFile(file){
  if(file.size > MAX_AVATAR_BYTES){
    toast(t('profile.avatarTooLarge'));
    return null;
  }
  if(AS_IS.includes(file.type)) return [await readFileAsDataUrl(file), file.type];
  if(file.type === 'image/jpeg'){
    // Пиксели не трогаем, но GPS и прочие метаданные контактам не отправляем.
    const clean = stripJpegMetadata(new Uint8Array(await file.arrayBuffer()));
    if(clean) return [await readFileAsDataUrl(new Blob([clean], { type: file.type })), file.type];
  }
  // Битый JPEG и форматы, которые другие устройства могут не показать (HEIC, BMP): JPEG в исходном разрешении.
  return [await resizeImageToJpegDataUrl(file, Infinity, 0.95), 'image/jpeg'];
}

// Несохранённые изменения аватара; сбрасываются при каждом открытии модалки.
const pending = createPendingImage({ previewFn: (b64, type) => renderPreview(b64, type) });

// Содержимое аватарки: картинка или инициалы (кнопка в шапке и превью в модалке).
function avatarHtml(photoB64, photoType){
  return photoB64
    ? html`<img src="${avatarSrc(dataUrlOf(photoB64, photoType))}" alt="">`
    : html`${initials(state.myBareJid || state.myJid || '?')}`;
}

export function renderAvatarButton(){
  const profile = profileStore.get();
  const btn = $('my-avatar-btn');
  if(!btn) return;
  setHTML(btn, avatarHtml(profile?.photoB64, profile?.photoType));
}

export function renderPreview(photoB64, photoType){
  setHTML($('profile-avatar-preview'), avatarHtml(photoB64, photoType));
  $('profile-avatar-remove').hidden = !photoB64;
}

// Сбрасывает несохранённый выбор при открытии модалки.
export function resetPending(){ pending.reset(); }

// Итоговые photoB64/photoType с учётом несохранённого выбора/удаления.
export function resolvePendingPhoto(profile){
  const current = profile?.photoB64 ? { b64: profile.photoB64, type: profile.photoType } : null;
  const photo = pending.resolve(current);
  return { photoB64: photo ? photo.b64 : null, photoType: photo ? photo.type : null };
}

// Вешает обработчики выбора/удаления фото; "Сохранить" обрабатывает modal.js (resolvePendingPhoto).
export function wireAvatarPicker(){
  wirePendingImagePicker({
    pickId: 'profile-avatar-pick',
    inputId: 'profile-avatar-input',
    removeId: 'profile-avatar-remove',
    pending,
    needImageKey: 'profile.needImageFile',
    errorKey: 'profile.imageProcessError',
    process: processAvatarFile,
  });
}
