// Большой data: URL (GIF-аватарка) не вставляем в разметку как есть: мегабайты в innerHTML при каждой перерисовке
// ростера подвешивают интерфейс. Один раз делаем blob: URL и переиспользуем его.
const MIN_LENGTH = 100_000;
const urls = new Map(); // dataUrl -> blob: URL

export function avatarSrc(dataUrl){
  if(!dataUrl || dataUrl.length < MIN_LENGTH) return dataUrl;
  let url = urls.get(dataUrl);
  if(!url){
    const comma = dataUrl.indexOf(',');
    const type = dataUrl.slice(5, dataUrl.indexOf(';'));
    const bytes = Uint8Array.from(atob(dataUrl.slice(comma + 1)), (c) => c.charCodeAt(0));
    url = URL.createObjectURL(new Blob([bytes], { type }));
    urls.set(dataUrl, url);
  }
  return url;
}
