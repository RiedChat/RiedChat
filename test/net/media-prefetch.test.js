import { describe, it, expect, vi } from 'vitest';

const calls = [];
vi.mock('../../src/net/media/worker-client.js', () => ({
  request: vi.fn(payload => new Promise(resolve => calls.push({ payload, resolve }))),
}));
vi.mock('../../src/net/history.js', () => ({ history: { dbName: 'db' } }));

const { media } = await import('../../src/net/media.js');

describe('предзагрузка', () => {
  it('идёт по одному файлу и не оставляет его в памяти', async () => {
    media.prefetch('a');
    media.prefetch('b');
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].payload).toMatchObject({ type: 'prefetch', url: 'b' });
    calls[0].resolve({ ok: true });
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    calls[1].resolve({ ok: true });
    expect(media.getCached('a')).toBeUndefined();
    expect(media.getCached('b')).toBeUndefined();
  });
});
