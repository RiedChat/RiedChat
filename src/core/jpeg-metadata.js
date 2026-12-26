// Убирает из JPEG метаданные (EXIF с GPS и моделью камеры, XMP, IPTC, комментарии, дописанные в конец файлы)
// без перекодирования: пиксели не меняются. Из EXIF остаётся только ориентация, иначе фото ляжет на бок.
const DROP = new Set([0xe1, 0xed, 0xfe]); // APP1 (EXIF/XMP), APP13 (IPTC), COM

// Значение тега Orientation из сегмента APP1 (с маркером), 1 - если его нет.
function orientationOf(seg){
  if(seg.length < 18 || String.fromCharCode(...seg.subarray(4, 8)) !== 'Exif') return 1;
  const view = new DataView(seg.buffer, seg.byteOffset + 10, seg.length - 10);
  const le = view.getUint16(0) === 0x4949;
  try{
    const ifd = view.getUint32(4, le);
    const count = view.getUint16(ifd, le);
    for(let i = 0; i < count; i++){
      const entry = ifd + 2 + i * 12;
      if(view.getUint16(entry, le) === 0x0112) return view.getUint16(entry + 8, le);
    }
  }catch{ /* битый EXIF: считаем, что поворота нет */ }
  return 1;
}

// Минимальный EXIF с одним тегом Orientation.
const orientationSegment = (value) => new Uint8Array([
  0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, // APP1, длина, "Exif"
  0x4d, 0x4d, 0, 42, 0, 0, 0, 8, // TIFF, big-endian, IFD0
  0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, value, 0, 0, // Orientation
  0, 0, 0, 0,
]);

// bytes: Uint8Array -> Uint8Array без метаданных; не JPEG или битая структура - null.
export function stripJpegMetadata(bytes){
  if(bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const parts = [];
  let orientation = 1;
  let pos = 2;
  while(pos + 1 < bytes.length){
    if(bytes[pos] !== 0xff) return null;
    const marker = bytes[pos + 1];
    if(marker === 0xff){ pos++; continue; } // заполнитель
    if(marker === 0xd9){
      const head = [bytes.subarray(0, 2), ...(orientation > 1 ? [orientationSegment(orientation)] : [])];
      const all = [...head, ...parts, bytes.subarray(pos, pos + 2)];
      const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
      all.reduce((at, p) => { out.set(p, at); return at + p.length; }, 0);
      return out;
    }
    let end = pos + 2 + ((bytes[pos + 2] << 8) | bytes[pos + 3]);
    if(!(end > pos + 3) || end > bytes.length) return null;
    // После SOS идут сжатые данные: до следующего маркера (FF00 и RST0-7 - часть данных).
    if(marker === 0xda){
      while(end + 1 < bytes.length &&
        !(bytes[end] === 0xff && bytes[end + 1] !== 0 && (bytes[end + 1] < 0xd0 || bytes[end + 1] > 0xd7))) end++;
    }
    const seg = bytes.subarray(pos, end);
    if(marker === 0xe1 && orientation === 1) orientation = orientationOf(seg);
    if(!DROP.has(marker)) parts.push(seg);
    pos = end;
  }
  return null;
}
