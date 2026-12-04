// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

const interfaces = vi.hoisted(() => ({ value: {} as Record<string, unknown[] | undefined> }));
vi.mock('node:os', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  networkInterfaces: () => interfaces.value,
}));
const toDataURL = vi.hoisted(() => vi.fn(async (url: string) => `data:image/png;base64,${url}`));
vi.mock('qrcode', () => ({ default: { toDataURL } }));

const { lanAddress, shareInfo } = await import('./share');

afterEach(() => {
  interfaces.value = {};
});

const ipv4 = (address: string, internal = false) => ({ family: 'IPv4', address, internal });

describe('lanAddress', () => {
  it('内部でない最初の IPv4 を返す', () => {
    interfaces.value = {
      lo: [ipv4('127.0.0.1', true)],
      docker: undefined,
      eth0: [{ family: 'IPv6', address: 'fe80::1', internal: false }, ipv4('192.168.1.20')],
      eth1: [ipv4('10.0.0.5')],
    };
    expect(lanAddress()).toBe('192.168.1.20');
  });

  it('無ければ null', () => {
    interfaces.value = { lo: [ipv4('127.0.0.1', true)] };
    expect(lanAddress()).toBeNull();
  });
});

describe('shareInfo', () => {
  it('LAN に公開するサーバーのプロトコル・ポートで URL と QR を作る', async () => {
    interfaces.value = { eth0: [ipv4('192.168.1.20')] };
    vi.stubEnv('AR_LAN_PORT', '3001');
    vi.stubEnv('AR_LAN_PROTOCOL', 'https');
    expect(await shareInfo('abc')).toEqual({
      url: 'https://192.168.1.20:3001/ar/abc/',
      qr: 'data:image/png;base64,https://192.168.1.20:3001/ar/abc/',
      secure: true,
    });
    expect(toDataURL).toHaveBeenCalledWith('https://192.168.1.20:3001/ar/abc/', {
      margin: 1,
      width: 240,
    });
  });

  it('HTTP は secure でない。LAN のアドレスが無ければ localhost', async () => {
    vi.stubEnv('AR_LAN_PORT', '3001');
    vi.stubEnv('AR_LAN_PROTOCOL', 'http');
    expect(await shareInfo('abc')).toMatchObject({
      url: 'http://localhost:3001/ar/abc/',
      secure: false,
    });
    vi.stubEnv('AR_LAN_PROTOCOL', '');
    expect((await shareInfo('abc'))?.url).toBe('http://localhost:3001/ar/abc/');
  });

  it('LAN に公開するサーバーが無ければ null', async () => {
    vi.stubEnv('AR_LAN_PORT', '');
    expect(await shareInfo('abc')).toBeNull();
    delete process.env.AR_LAN_PORT;
    expect(await shareInfo('abc')).toBeNull();
  });
});
