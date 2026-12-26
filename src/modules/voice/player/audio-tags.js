// Теги и обложка аудио: ID3v2 (mp3, aac), MP4 (m4a), FLAC, Ogg Vorbis/Opus. Возвращает {title, artist, cover} или null.
import { parseId3 } from './id3-parser.js';

const utf8 = new TextDecoder();
const ascii = (b, o, n) => String.fromCharCode(...b.subarray(o, o + n));
const u32 = (b, o) => new DataView(b.buffer, b.byteOffset).getUint32(o);
const u32le = (b, o) => new DataView(b.buffer, b.byteOffset).getUint32(o, true);
const coverUrl = (data, mime) =>
  URL.createObjectURL(new Blob([data], {type: /^image\//.test(mime) ? mime : 'image/jpeg'}));

// ---- MP4: moov > udta > meta > ilst > (©nam | ©ART | covr) > data ----
function* atoms(b, from, to){
  let o = from;
  while(o + 8 <= to){
    const size = u32(b, o);
    const end = size === 0 ? to : o + size;
    if(size === 1 || end > to || end < o + 8) return;
    yield { type: ascii(b, o + 4, 4), start: o + 8, end };
    o = end;
  }
}

function parseMp4(b){
  const out = {};
  const walk = (from, to) => {
    for(const a of atoms(b, from, to)){
      if(a.type === 'moov' || a.type === 'udta' || a.type === 'ilst') walk(a.start, a.end);
      else if(a.type === 'meta') walk(a.start + 4, a.end); // 4 байта версии и флагов
      else if(a.type === '\u00a9nam' || a.type === '\u00a9ART' || a.type === 'covr'){
        for(const d of atoms(b, a.start, a.end)){
          if(d.type !== 'data') continue;
          const value = b.subarray(d.start + 8, d.end); // тип и локаль
          if(a.type === 'covr') out.cover ||= coverUrl(value, u32(b, d.start) === 14 ? 'image/png' : 'image/jpeg');
          else out[a.type === '\u00a9nam' ? 'title' : 'artist'] ||= utf8.decode(value).trim();
        }
      }
    }
  };
  walk(0, b.length);
  return out;
}

// ---- блоки FLAC: картинка и Vorbis comment (они же внутри Ogg) ----
function readPicture(b, out){
  let o = 4;
  const mimeLen = u32(b, o); o += 4;
  const mime = ascii(b, o, mimeLen); o += mimeLen;
  o += 4 + u32(b, o); // описание
  o += 16;            // ширина, высота, глубина, число цветов
  const len = u32(b, o); o += 4;
  out.cover ||= coverUrl(b.subarray(o, o + len), mime);
}

function readComments(b, out){
  let o = 4 + u32le(b, 0); // vendor
  let count = u32le(b, o); o += 4;
  while(count-- > 0 && o + 4 <= b.length){
    const len = u32le(b, o); o += 4;
    const entry = utf8.decode(b.subarray(o, o + len)); o += len;
    const eq = entry.indexOf('=');
    const key = entry.slice(0, eq).toUpperCase(), value = entry.slice(eq + 1).trim();
    if(key === 'TITLE') out.title ||= value;
    else if(key === 'ARTIST') out.artist ||= value;
    else if(key === 'METADATA_BLOCK_PICTURE'){
      try{ readPicture(Uint8Array.from(atob(value), c => c.charCodeAt(0)), out); }catch{ /* обложка необязательна */ }
    }
  }
}

function parseFlac(b){
  const out = {};
  let o = 4;
  while(o + 4 <= b.length){
    const type = b[o] & 0x7f, last = b[o] & 0x80;
    const len = (b[o+1] << 16) | (b[o+2] << 8) | b[o+3];
    const block = b.subarray(o + 4, o + 4 + len);
    if(type === 4) readComments(block, out);
    if(type === 6) readPicture(block, out);
    if(last) break;
    o += 4 + len;
  }
  return out;
}

// Второй пакет потока Ogg - комментарии; с обложкой он занимает несколько страниц.
function parseOgg(b){
  const parts = [];
  let o = 0, packet = 0, serial = null;
  while(o + 27 <= b.length && ascii(b, o, 4) === 'OggS' && packet < 2){
    const count = b[o + 26];
    const table = b.subarray(o + 27, o + 27 + count);
    let p = o + 27 + count;
    serial ??= u32le(b, o + 14);
    const own = u32le(b, o + 14) === serial;
    for(const size of table){
      if(own && packet === 1) parts.push(b.subarray(p, p + size));
      p += size;
      if(own && size < 255 && ++packet === 2) break;
    }
    o = o + 27 + count + table.reduce((sum, n) => sum + n, 0);
  }
  const data = new Uint8Array(parts.reduce((sum, x) => sum + x.length, 0));
  let at = 0;
  for(const x of parts){ data.set(x, at); at += x.length; }
  const out = {};
  if(ascii(data, 0, 8) === 'OpusTags') readComments(data.subarray(8), out);
  else if(ascii(data, 1, 6) === 'vorbis') readComments(data.subarray(7), out);
  return out;
}

export function parseAudioTags(arrayBuffer){
  const b = new Uint8Array(arrayBuffer);
  if(b.length < 12) return null;
  try{
    let out;
    if(ascii(b, 0, 3) === 'ID3') return parseId3(arrayBuffer);
    if(ascii(b, 4, 4) === 'ftyp') out = parseMp4(b);
    else if(ascii(b, 0, 4) === 'fLaC') out = parseFlac(b);
    else if(ascii(b, 0, 4) === 'OggS') out = parseOgg(b);
    else return null;
    return (out.title || out.artist || out.cover) ? out : null;
  }catch{
    return null; // битые теги не должны ронять плеер
  }
}
