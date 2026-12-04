// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

const interfaces = vi.hoisted(() => ({ value: {} as Record<string, unknown[] | undefined> }));
vi.mock('node:os', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  networkInterfaces: () => interfaces.value,
}));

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
  it('LAN のアドレスと同じプロトコル・ポートで URL と QR を作る', async () => {
    interfaces.value = { eth0: [ipv4('192.168.1.20')] };
    const info = await shareInfo('https://localhost:3000/api/projects/x/share', 'abc');
    expect(info.url).toBe('https://192.168.1.20:3000/ar/abc/');
    expect(info.secure).toBe(true);
    expect(info.qr).toMatch(/^data:image\/png;base64,/);
  });

  it('LAN のアドレスが無ければリクエストのホストを使う。HTTP は secure でない', async () => {
    const info = await shareInfo('http://example.test/api/projects/x/share', 'abc');
    expect(info.url).toBe('http://example.test/ar/abc/');
    expect(info.secure).toBe(false);
  });
});
