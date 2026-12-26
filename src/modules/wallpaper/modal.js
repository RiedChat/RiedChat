// ===================== modules/wallpaper/modal.js =====================
// Обои в модалке профиля: пикер файла, GIF-ветка, превью, удаление. Применение к DOM - render.js, хранение - storage.js.
import { $, toast, wireFilePicker } from '../../core/dom-utils.js';
import { errMsg } from '../../core/debug-log.js';
import { readFileAsDataUrl, resizeImageToJpegDataUrl, dataUrlOf } from '../../core/image-utils.js';
import { createPendingImage, wirePendingImagePicker } from '../../core/pending-image.js';
import { t } from '../../i18n/t.js';

import { matchArchive } from './archive-match.js';
import { applyWallpaper } from './render.js';
import { SLOTS, isLightTheme } from './storage.js';
import { readZip } from './zip.js';

function renderWallpaperPreview(prefix, b64, type){
  const preview = $(prefix + '-preview');
  if(!preview) return;
  preview.style.backgroundImage = b64 ? `url(${dataUrlOf(b64, type)})` : '';
  $(prefix + '-remove').hidden = !b64;
}

// Несохранённые изменения обоев по областям; сбрасываются при каждом открытии модалки профиля.
// У каждой темы свой набор: pending.dark / pending.light.
const slots = SLOTS.map(slot => {
  const pendingFor = (light) => createPendingImage({
    previewFn: (b64, type) => { if(light === isLightTheme()) renderWallpaperPreview(slot.prefix, b64, type); },
  });
  return { ...slot, pending: { dark: pendingFor(false), light: pendingFor(true) } };
});

const themeName = () => (isLightTheme() ? 'light' : 'dark');
const storeOf = (slot, theme) => (theme === 'light' ? slot.lightStore : slot.store);

// Превью и подпись набора текущей темы (открытие модалки и переключение темы).
export function renderThemeSlots(){
  const theme = themeName();
  $('wallpaper-theme-note').textContent = t(theme === 'light' ? 'wallpaper.lightSet' : 'wallpaper.darkSet');
  for(const slot of slots){
    const wallpaper = slot.pending[theme].resolve(storeOf(slot, theme).get());
    renderWallpaperPreview(slot.prefix, wallpaper?.b64, wallpaper?.type);
  }
}

// При открытии модалки: сброс pending-состояния и превью сохранённых обоев.
export function openInModal(){
  for(const { pending } of slots){
    pending.dark.reset();
    pending.light.reset();
  }
  renderThemeSlots();
}

// GIF не гоняем через canvas.toDataURL (останется один кадр): сохраняем как есть, ограничивая размер.
const MAX_GIF_BYTES = 20 * 1024 * 1024;

async function processWallpaperFile(file){
  if(file.type === 'image/gif'){
    if(file.size > MAX_GIF_BYTES){
      toast(t('wallpaper.gifTooLarge'));
      return null;
    }
    return [await readFileAsDataUrl(file), 'image/gif'];
  }
  // До 4K по большей стороне (3840x2160 или 2160x3840); меньшие картинки не увеличиваются.
  return [await resizeImageToJpegDataUrl(file, 3840, 0.92), 'image/jpeg'];
}

// Архив с картинками: заполняет все найденные в нём пункты и сразу сохраняет. Остальные пункты не меняются.
async function importArchive([file]){
  try{
    const device = window.matchMedia('(pointer: coarse)').matches ? 'phone' : 'pc';
    const found = matchArchive(await readZip(file), slots.map((slot) => slot.key), device);
    if(!found.size){
      toast(t('wallpaper.archiveEmpty'));
      return;
    }
    for(const { key, pending } of slots){
      const match = found.get(key);
      if(!match) continue;
      const image = new File([await match.entry.read()], match.entry.name, { type: match.type });
      const picked = await processWallpaperFile(image);
      if(picked) pending[themeName()].set(picked[0], picked[1]);
    }
    await commit();
  }catch(err){
    toast(t('wallpaper.imageProcessError', { error: errMsg(err) }));
  }
}

// Один раз при инициализации: обработчики пикера файла и кнопки "Сбросить".
export function wireModal(){
  wireFilePicker('wallpaper-archive-pick', 'wallpaper-archive-input', importArchive);
  for(const { prefix, pending } of slots){
    wirePendingImagePicker({
      pickId: prefix + '-pick',
      inputId: prefix + '-input',
      removeId: prefix + '-remove',
      // Выбор и сброс идут в набор той темы, что включена сейчас.
      pending: {
        set: (dataUrl, type) => pending[themeName()].set(dataUrl, type),
        remove: () => pending[themeName()].remove(),
      },
      needImageKey: 'wallpaper.needImageFile',
      errorKey: 'wallpaper.imageProcessError',
      process: processWallpaperFile,
    });
  }
}

// Из обработчика "Сохранить": применяет pending-изменения. Неизменённые области не перезаписываются.
export async function commit(){
  const writes = slots.flatMap((slot) => ['dark', 'light'].map((theme) => {
    const store = storeOf(slot, theme);
    const current = store.get();
    const next = slot.pending[theme].resolve(current);
    slot.pending[theme].reset();
    return next === current ? true : store.set(next);
  }));
  if((await Promise.all(writes)).includes(false)) toast(t('wallpaper.saveFailed'));
  await applyWallpaper();
  renderThemeSlots();
}
