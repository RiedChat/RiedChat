// ===================== modules/wallpaper/archive-match.js =====================
// Какой файл архива в какой пункт идёт. Имя файла содержит ключ пункта: chat, header, input_background,
// input_field, bubble, border, text, icons, overlay; опционально pc или phone. Примеры: chat.png, black_phone_header_2160x240.png.
const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };

// device: 'pc' | 'phone'. Файл с меткой своего устройства важнее файла без метки, чужой пропускается.
export function matchArchive(entries, keys, device){
  const found = new Map(); // key -> { entry, type, score }
  for(const entry of entries){
    if(entry.name.startsWith('__MACOSX/')) continue;
    const base = entry.name.split('/').pop().toLowerCase();
    const type = TYPES[base.split('.').pop()];
    if(!type || base.startsWith('.')) continue;
    const words = base.replace(/\.[^.]+$/, '').split(/[^a-z]+/);
    const joined = '_' + words.join('_') + '_';
    const key = keys.find((k) => joined.includes('_' + k + '_'));
    const tag = words.find((w) => w === 'pc' || w === 'phone');
    if(!key || (tag && tag !== device)) continue;
    const score = tag ? 1 : 0;
    if(!found.has(key) || score > found.get(key).score) found.set(key, { entry, type, score });
  }
  return found;
}
