import { describe, it, expect, vi, beforeEach } from 'vitest';

const prompt = vi.fn();
const onLoggedIn = vi.fn();
vi.mock('../../src/ui/vault-modal.js', () => ({ promptVaultPassphrase: (...a) => prompt(...a) }));
vi.mock('../../src/net/connection/bootstrap.js', () => ({ onLoggedIn: () => onLoggedIn() }));
vi.mock('../../src/ui/login-screen.js', () => ({ setLoginStatus: vi.fn(), setConnectBtnEnabled: vi.fn(), setAutoConnecting: vi.fn() }));
vi.mock('../../src/i18n/t.js', () => ({ t: key => key }));

import { LS_KEY } from '../../src/core/constants.js';
import { state } from '../../src/core/state.js';
import { vault } from '../../src/crypto/vault.js';
import { connect } from '../../src/net/connection/connect.js';
import { setConnectBtnEnabled } from '../../src/ui/login-screen.js';

let callback;
const disconnect = vi.fn();
globalThis.Strophe = {
  Status: { CONNECTING: 1, CONNFAIL: 2, AUTHFAIL: 4, CONNECTED: 5, DISCONNECTED: 6 },
  Connection: class { jid = 'a@x/r'; connect(j, p, cb){ callback = cb; } disconnect = disconnect; },
  getBareJidFromJid: j => j.split('/')[0],
  getResourceFromJid: j => j.split('/')[1],
};
const login = () => { connect('wss://x', 'a@x', 'p', false); return callback(5); };

describe('вход: пароль-фраза', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="app"></div><div id="toast"></div>';
    localStorage.clear();
    Object.assign(state, { vaultKey: null, vaultBlob: null, lastPersistedAccount: null });
    vi.clearAllMocks();
  });

  const expectAborted = () => {
    expect(onLoggedIn).not.toHaveBeenCalled();
    expect(disconnect).toHaveBeenCalled();
    expect(setConnectBtnEnabled).toHaveBeenCalledWith(true);
    expect(state.vaultKey).toBeNull();
  };

  it('отмена при создании фразы прерывает вход', async () => {
    prompt.mockResolvedValue(null);
    await login();
    expectAborted();
    expect(prompt).toHaveBeenCalledTimes(1);
  });

  it('отмена и неверная фраза при разблокировке прерывают вход, следующая попытка спрашивает снова', async () => {
    const key = await vault.setupPassphrase('right');
    localStorage.setItem(LS_KEY, JSON.stringify(await vault.encrypt(key, { account: null, omemoKeys: {}, historyKeys: {} })));
    for(const answer of [null, 'wrong']){
      prompt.mockResolvedValueOnce(answer);
      await login();
      expectAborted();
    }
    prompt.mockResolvedValueOnce('right');
    await login();
    expect(onLoggedIn).toHaveBeenCalledTimes(1);
  });
});
