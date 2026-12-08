// @vitest-environment node
import { EventEmitter } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LAN_STATUS_FILE, readLanStatus } from '../src/lib/server/lanStatus.ts';
import { lanAddress } from '../src/lib/server/share.ts';
import {
  CERT_FILES,
  CERT_WAIT_MS,
  type DevDeps,
  defaultDeps,
  LAN_PORT,
  NEXT_PORT,
  nextArgs,
  startDev,
  waitForFiles,
} from './dev-server.ts';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'dev-server-'));
});
afterEach(async () => {
  process.removeAllListeners('SIGINT');
  process.removeAllListeners('SIGTERM');
  process.exitCode = undefined;
  await rm(dir, { recursive: true, force: true });
});

describe('nextArgs', () => {
  it('開発サーバーは localhost:3000 だけで待ち受ける', () => {
    expect(nextArgs(false)).toEqual([
      'exec',
      'next',
      'dev',
      '--hostname',
      '127.0.0.1',
      '--port',
      '3000',
    ]);
    expect(nextArgs(true)).toEqual([
      'exec',
      'next',
      'dev',
      '--hostname',
      '127.0.0.1',
      '--port',
      '3000',
      '--experimental-https',
    ]);
    expect(NEXT_PORT).toBe(3000);
    expect(LAN_PORT).toBe(3001);
    expect(CERT_WAIT_MS).toBe(60_000);
    expect(CERT_FILES).toEqual({
      key: join('certificates', 'localhost-key.pem'),
      cert: join('certificates', 'localhost.pem'),
    });
  });
});

describe('waitForFiles', () => {
  it('すべてそろえば true', async () => {
    const file = join(dir, 'a');
    setTimeout(() => void writeFile(file, 'x'), 30);
    expect(await waitForFiles([file], 2000, 10)).toBe(true);
  });

  it('時間が 0 なら待たずに false', async () => {
    const started = Date.now();
    expect(await waitForFiles([join(dir, 'none')], 0, 5000)).toBe(false);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('時間内にそろわなければ false', async () => {
    const started = Date.now();
    expect(await waitForFiles([join(dir, 'none')], 50, 10)).toBe(false);
    expect(Date.now() - started).toBeGreaterThanOrEqual(45);
  });
});

function fakeChild() {
  const child = new EventEmitter() as EventEmitter & { kill: ReturnType<typeof vi.fn> };
  child.kill = vi.fn();
  return child;
}

function fakeDeps(overrides: Partial<DevDeps> = {}) {
  const child = fakeChild();
  const server = Object.assign(new EventEmitter(), { listen: vi.fn(), close: vi.fn() });
  const deps: DevDeps = {
    spawn: vi.fn(() => child as never),
    createLanServer: vi.fn(() => server as unknown as Server),
    waitForFiles: vi.fn(async () => true),
    lanAddress: vi.fn(() => '192.168.1.20'),
    log: vi.fn(),
    writeStatus: vi.fn(),
    ...overrides,
  };
  return { deps, child, server };
}

describe('startDev', () => {
  it('HTTP: 開発サーバーに LAN のポートを渡し、LAN のサーバーを 0.0.0.0:3001 で開く', async () => {
    const { deps, server } = fakeDeps();
    const started = await startDev([], dir, deps);
    expect(started).toBe(server);
    const statusFile = join(dir, LAN_STATUS_FILE);
    expect(deps.spawn).toHaveBeenCalledWith('pnpm', nextArgs(false), {
      cwd: dir,
      stdio: 'inherit',
      env: expect.objectContaining({
        AR_LAN_PORT: '3001',
        AR_LAN_PROTOCOL: 'http',
        AR_LAN_STATUS_FILE: statusFile,
      }),
    });
    expect(vi.mocked(deps.writeStatus).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(deps.spawn).mock.invocationCallOrder[0] as number,
    );
    expect(deps.writeStatus).toHaveBeenCalledWith(statusFile, { state: 'starting' });
    expect(deps.waitForFiles).not.toHaveBeenCalled();
    expect(deps.createLanServer).toHaveBeenCalledWith(false, dir);
    expect(server.listen).toHaveBeenCalledWith(3001, '0.0.0.0');
    expect(deps.log).not.toHaveBeenCalled();
    server.emit('listening');
    expect(deps.writeStatus).toHaveBeenLastCalledWith(statusFile, { state: 'ready' });
    expect(deps.log).toHaveBeenCalledWith(
      '生成ページを LAN に公開しています: http://192.168.1.20:3001/ar/<ID>/',
    );
  });

  it('HTTPS: 証明書ができるのを待ってから HTTPS で開く。LAN のアドレスが無ければ localhost', async () => {
    const { deps, server } = fakeDeps({ lanAddress: vi.fn(() => null) });
    await startDev(['--https'], dir, deps);
    server.emit('listening');
    expect(deps.spawn).toHaveBeenCalledWith(
      'pnpm',
      nextArgs(true),
      expect.objectContaining({
        env: expect.objectContaining({ AR_LAN_PROTOCOL: 'https' }),
      }),
    );
    expect(deps.waitForFiles).toHaveBeenCalledWith(
      [join(dir, CERT_FILES.key), join(dir, CERT_FILES.cert)],
      60_000,
    );
    expect(deps.createLanServer).toHaveBeenCalledWith(true, dir);
    expect(deps.log).toHaveBeenCalledWith(
      '生成ページを LAN に公開しています: https://localhost:3001/ar/<ID>/',
    );
  });

  it('証明書ができなければ LAN には出さずに知らせる', async () => {
    const { deps } = fakeDeps({ waitForFiles: vi.fn(async () => false) });
    expect(await startDev(['--https'], dir, deps)).toBeNull();
    expect(deps.createLanServer).not.toHaveBeenCalled();
    expect(deps.writeStatus).toHaveBeenLastCalledWith(join(dir, LAN_STATUS_FILE), {
      state: 'unavailable',
      reason: 'cert',
    });
    expect(deps.log).toHaveBeenCalledWith(
      '証明書ができなかったため、生成ページを LAN に公開できません',
    );
  });

  it('3001 番を開けなければ、開けない理由を書いて知らせる（開発サーバーは動かしたまま）', async () => {
    const { deps, server, child } = fakeDeps();
    await startDev([], dir, deps);
    server.emit('error', Object.assign(new Error('listen EADDRINUSE'), { code: 'EADDRINUSE' }));
    expect(deps.writeStatus).toHaveBeenLastCalledWith(join(dir, LAN_STATUS_FILE), {
      state: 'unavailable',
      reason: 'port',
    });
    expect(deps.log).toHaveBeenCalledWith(
      '3001 番を使えなかったため、生成ページを LAN に公開できません（listen EADDRINUSE）',
    );
    expect(child.kill).not.toHaveBeenCalled();
  });

  it('開発サーバーが終わったら LAN のサーバーを閉じ、同じ終了コードにする', async () => {
    const { deps, child, server } = fakeDeps();
    await startDev([], dir, deps);
    child.emit('exit', 3);
    expect(server.close).toHaveBeenCalled();
    expect(process.exitCode).toBe(3);
    const other = fakeDeps();
    await startDev([], dir, other.deps);
    other.child.emit('exit', null);
    expect(process.exitCode).toBe(1);
  });

  it('LAN のサーバーを開く前に終わっても落ちない', async () => {
    const { deps, child } = fakeDeps({ waitForFiles: vi.fn(async () => false) });
    await startDev(['--https'], dir, deps);
    child.emit('exit', 0);
    expect(process.exitCode).toBe(0);
  });

  it('Ctrl+C・終了の合図を開発サーバーへ伝える', async () => {
    for (const signal of ['SIGINT', 'SIGTERM'] as const) {
      const { deps, child } = fakeDeps();
      await startDev([], dir, deps);
      process.emit(signal);
      expect(child.kill).toHaveBeenCalledWith('SIGINT');
    }
  });
});

describe('defaultDeps', () => {
  it('LAN のサーバーは HTTP か、証明書つきの HTTPS', async () => {
    const http = defaultDeps.createLanServer(false, dir);
    expect(http.constructor.name).toBe('Server');
    expect('setSecureContext' in http).toBe(false);
    await expect(async () => defaultDeps.createLanServer(true, dir)).rejects.toThrow(/ENOENT/);
    const { execFileSync } = await import('node:child_process');
    const { mkdir } = await import('node:fs/promises');
    await mkdir(join(dir, 'certificates'));
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-days',
        '1',
        '-subj',
        '/CN=localhost',
        '-keyout',
        join(dir, CERT_FILES.key),
        '-out',
        join(dir, CERT_FILES.cert),
      ],
      { stdio: 'ignore' },
    );
    const https = defaultDeps.createLanServer(true, dir);
    expect('setSecureContext' in https).toBe(true);
  });

  it('LAN のサーバーは生成ページを返す', async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const { mkdir } = await import('node:fs/promises');
    await mkdir(join(dir, 'output', id), { recursive: true });
    await writeFile(join(dir, 'output', id, 'index.html'), 'ok');
    const server = defaultDeps.createLanServer(false, dir);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as { port: number };
    const response = await fetch(`http://127.0.0.1:${port}/ar/${id}/`);
    expect(await response.text()).toBe('ok');
    await new Promise((resolve) => server.close(resolve));
  });

  it('状態はファイルに書く', async () => {
    const file = join(dir, LAN_STATUS_FILE);
    defaultDeps.writeStatus(file, { state: 'ready' });
    expect(await readLanStatus(file)).toEqual({ state: 'ready' });
  });

  it('子プロセスの起動・待ち・ログをそのまま使う', async () => {
    const write = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    defaultDeps.log('hello');
    expect(write).toHaveBeenCalledWith('hello\n');
    expect(defaultDeps.lanAddress).toBe(lanAddress);
    expect(await defaultDeps.waitForFiles([], 0)).toBe(true);
    const child = defaultDeps.spawn(process.execPath, ['-e', 'process.exit(0)'], {});
    const code = await new Promise((resolve) => child.once('exit', resolve));
    expect(code).toBe(0);
  });
});
