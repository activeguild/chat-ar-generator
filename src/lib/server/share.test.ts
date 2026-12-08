// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writeLanStatus } from './lanStatus';

const interfaces = vi.hoisted(() => ({ value: {} as Record<string, unknown[] | undefined> }));
vi.mock('node:os', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  networkInterfaces: () => interfaces.value,
}));
const toDataURL = vi.hoisted(() => vi.fn(async (url: string) => `data:image/png;base64,${url}`));
vi.mock('qrcode', () => ({ default: { toDataURL } }));

const { lanAddress, shareInfo } = await import('./share');

let statusFile: string;
let dir: string;
beforeEach(async () => {
  const { tmpdir } = await vi.importActual<typeof import('node:os')>('node:os');
  dir = await mkdtemp(join(tmpdir(), 'share-'));
  statusFile = join(dir, 'lan-status.json');
  toDataURL.mockClear();
  vi.stubEnv('AR_LAN_STATUS_FILE', statusFile);
  writeLanStatus(statusFile, { state: 'ready' });
});
afterEach(async () => {
  interfaces.value = {};
  await rm(dir, { recursive: true, force: true });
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
      status: 'ready',
      url: 'https://192.168.1.20:3001/ar/abc/',
      qr: 'data:image/png;base64,https://192.168.1.20:3001/ar/abc/',
      secure: true,
    });
    expect(toDataURL).toHaveBeenCalledWith('https://192.168.1.20:3001/ar/abc/', {
      margin: 1,
      width: 240,
    });
  });

  it('HTTP は secure でない', async () => {
    interfaces.value = { eth0: [ipv4('192.168.1.20')] };
    vi.stubEnv('AR_LAN_PORT', '3001');
    vi.stubEnv('AR_LAN_PROTOCOL', 'http');
    expect(await shareInfo('abc')).toMatchObject({
      status: 'ready',
      url: 'http://192.168.1.20:3001/ar/abc/',
      secure: false,
    });
    vi.stubEnv('AR_LAN_PROTOCOL', '');
    expect(await shareInfo('abc')).toMatchObject({ url: 'http://192.168.1.20:3001/ar/abc/' });
  });

  it('LAN のアドレスが無ければ、URL と QR の代わりに理由を返す', async () => {
    vi.stubEnv('AR_LAN_PORT', '3001');
    expect(await shareInfo('abc')).toEqual({
      status: 'unavailable',
      reason: 'LAN のアドレスが見つかりません',
    });
    expect(toDataURL).not.toHaveBeenCalled();
  });

  it.each([
    ['port', '3001 番を使えませんでした'],
    ['cert', '証明書を作れませんでした'],
  ] as const)('LAN のサーバーを開けなかった（%s）ときは理由を返す', async (reason, text) => {
    interfaces.value = { eth0: [ipv4('192.168.1.20')] };
    vi.stubEnv('AR_LAN_PORT', '3001');
    writeLanStatus(statusFile, { state: 'unavailable', reason });
    expect(await shareInfo('abc')).toEqual({ status: 'unavailable', reason: text });
  });

  it('LAN のサーバーがまだ起動中なら starting', async () => {
    interfaces.value = { eth0: [ipv4('192.168.1.20')] };
    vi.stubEnv('AR_LAN_PORT', '3001');
    writeLanStatus(statusFile, { state: 'starting' });
    expect(await shareInfo('abc')).toEqual({ status: 'starting' });
  });

  it('状態ファイルの指定が空なら、LAN のサーバーは無いものとして null', async () => {
    interfaces.value = { eth0: [ipv4('192.168.1.20')] };
    vi.stubEnv('AR_LAN_PORT', '3001');
    writeLanStatus(statusFile, { state: 'ready' });
    vi.stubEnv('AR_LAN_STATUS_FILE', '');
    expect(await shareInfo('abc')).toBeNull();
  });

  it('LAN に公開するサーバーが無ければ null', async () => {
    vi.stubEnv('AR_LAN_PORT', '');
    expect(await shareInfo('abc')).toBeNull();
    delete process.env.AR_LAN_PORT;
    expect(await shareInfo('abc')).toBeNull();
  });
});
