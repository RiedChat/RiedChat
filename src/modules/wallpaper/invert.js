// Инверсия картинки скина для светлой темы, когда свой светлый скин не задан. GIF превращается в один кадр.
import { makeCanvas } from '../../core/image-utils.js';

export async function invertImage({ b64, type }){
  // fetch(data:) запрещён CSP (connect-src), поэтому Blob собираем вручную.
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const bitmap = await createImageBitmap(new Blob([bytes], { type: type || 'image/jpeg' }));
  const canvas = makeCanvas(bitmap.width, bitmap.height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0);
  // difference с белым вместо ctx.filter: filter нет в Safari.
  ctx.globalCompositeOperation = 'difference';
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // Возвращаем исходную прозрачность.
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const outType = type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
  return { b64: canvas.toDataURL(outType, 0.92).split(',')[1], type: outType };
}
