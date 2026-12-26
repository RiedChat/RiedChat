// ===================== modules/wallpaper/zip.js =====================
// Минимальное чтение ZIP без зависимостей: методы stored (0) и deflate (8). ZIP64 и шифрование не поддерживаются.
const MAX_ENTRY_BYTES = 32 * 1024 * 1024;

// -> [{ name, read(): Promise<Blob> }]
export async function readZip(file){
  const buf = await file.arrayBuffer();
  const view = new DataView(buf);
  let end = buf.byteLength - 22;
  const min = Math.max(0, end - 0xffff);
  while(end >= min && view.getUint32(end, true) !== 0x06054b50) end--;
  if(end < min) throw new Error('not a zip archive');

  const count = view.getUint16(end + 10, true);
  let pos = view.getUint32(end + 16, true);
  const entries = [];
  for(let i = 0; i < count; i++){
    if(view.getUint32(pos, true) !== 0x02014b50) throw new Error('broken zip archive');
    const flags = view.getUint16(pos + 8, true);
    const method = view.getUint16(pos + 10, true);
    const packed = view.getUint32(pos + 20, true);
    const size = view.getUint32(pos + 24, true);
    const nameLen = view.getUint16(pos + 28, true);
    const skip = nameLen + view.getUint16(pos + 30, true) + view.getUint16(pos + 32, true);
    const local = view.getUint32(pos + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(buf, pos + 46, nameLen));
    pos += 46 + skip;
    if(flags & 1 || (method !== 0 && method !== 8) || size > MAX_ENTRY_BYTES) continue;
    entries.push({
      name,
      async read(){
        const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
        const data = new Blob([new Uint8Array(buf, start, packed)]);
        if(method === 0) return data;
        return new Response(data.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
      },
    });
  }
  return entries;
}
