import { describe, it, expect } from 'vitest';

import { stripJpegMetadata } from '../../src/core/jpeg-metadata.js';

const seg = (marker, data) => [0xff, marker, 0, data.length + 2, ...data];
const text = (s) => [...s].map((c) => c.charCodeAt(0));
const SCAN = [...seg(0xda, [1, 2]), 0x11, 0xff, 0x00, 0x22];

describe('stripJpegMetadata', () => {
  it('убирает XMP, комментарии и хвост после EOI, не трогая скан', () => {
    const input = new Uint8Array([0xff, 0xd8, ...seg(0xe1, text('http GPS')), ...seg(0xfe, text('note')),
      ...SCAN, 0xff, 0xd9, 1, 2, 3]);
    expect([...stripJpegMetadata(input)]).toEqual([0xff, 0xd8, ...SCAN, 0xff, 0xd9]);
  });

  it('не JPEG - null', () => {
    expect(stripJpegMetadata(new Uint8Array([1, 2, 3, 4]))).toBeNull();
  });
});
