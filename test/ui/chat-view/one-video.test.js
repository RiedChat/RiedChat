import { describe, it, expect, vi } from 'vitest';

const released = [];
vi.mock('../../../src/net/media.js', () => ({ media: {
  decrypt: vi.fn(async url => ({ status: 'done', kind: 'video', blobUrl: 'blob:' + url.slice(-6) })),
  release: url => released.push(url), getCached: () => undefined, prefetch: () => {},
} }));
vi.mock('../../../src/core/modules.js', () => ({ loadModules: async () => {}, hasHook: () => true, hasModule: () => true,
  runHook: (n, host, blobUrl) => { host.innerHTML = `<video src="${blobUrl}"></video>`; } }));

const { loadDeferredMedia } = await import('../../../src/ui/chat-view/media-loader/encrypted-media.js');
const { media } = await import('../../../src/net/media.js');

describe('видео', () => {
  it('расшифровывается только по нажатию и не больше одного', async () => {
    HTMLMediaElement.prototype.pause = () => {};
    HTMLMediaElement.prototype.load = () => {};
    HTMLMediaElement.prototype.play = async () => {};
    const make = url => { const d = document.createElement('div'); d.className = 'media-frame'; document.body.append(d);
      loadDeferredMedia(d, url, false, 'a@x'); return d; };
    const a = make('aesgcm://h/a.mp4#aa'), b = make('aesgcm://h/b.mp4#bb');
    expect(media.decrypt).not.toHaveBeenCalled();
    a.click(); await vi.waitFor(() => expect(a.querySelector('video')).toBeTruthy());
    b.click(); await vi.waitFor(() => expect(b.querySelector('video')).toBeTruthy());
    expect(a.querySelector('video')).toBeNull();
    expect(released).toEqual(['aesgcm://h/a.mp4#aa']);
    a.click(); await vi.waitFor(() => expect(a.querySelector('video')).toBeTruthy());
    expect(document.querySelectorAll('video').length).toBe(1);
  });
});
