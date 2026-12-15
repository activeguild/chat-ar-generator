// @vitest-environment node
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createArLanHandler } from './arLanServer';

const ID = '11111111-1111-4111-8111-111111111111';
let root: string;
let server: Server;
let base: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'ar-lan-'));
  await mkdir(join(root, ID));
  await writeFile(join(root, ID, 'index.html'), '<p>ar</p>');
  await mkdir(join(root, ID, 'broken.js'));
  const handler = createArLanHandler(root);
  server = createServer((req, res) => void handler(req, res));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(async () => {
  await new Promise((resolve) => server.close(resolve));
  await rm(root, { recursive: true, force: true });
});

const fetchRaw = (path: string, init: RequestInit = {}) =>
  fetch(`${base}${path}`, { redirect: 'manual', ...init });

describe('createArLanHandler', () => {
  it('生成ページのファイルを返し、キャッシュさせない', async () => {
    const response = await fetchRaw(`/ar/${ID}/?v=3`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.text()).toBe('<p>ar</p>');
  });

  it('HEAD は本文なしで同じヘッダー', async () => {
    const response = await fetchRaw(`/ar/${ID}/`, { method: 'HEAD' });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(await response.text()).toBe('');
  });

  it('/ar/<ID> は 308 で /ar/<ID>/ へ', async () => {
    const response = await fetchRaw(`/ar/${ID}`);
    expect(response.status).toBe(308);
    expect(response.headers.get('location')).toBe(`/ar/${ID}/`);
  });

  it.each(['/', '/api/projects', `/projects/${ID}`, '/_next/static/x.js', `/ar/${ID}/nothing.js`])(
    'チャット画面・API・無いファイル（%s）は 404',
    async (path) => {
      const response = await fetchRaw(path);
      expect(response.status).toBe(404);
      expect(response.headers.get('content-type')).toBe('text/plain; charset=utf-8');
      expect(await response.text()).toBe('Not Found');
    },
  );

  it('GET / HEAD 以外は 404', async () => {
    const response = await fetchRaw(`/ar/${ID}/`, { method: 'POST', body: 'x' });
    expect(response.status).toBe(404);
  });

  it('読めないときは 500 にしてログを残す（中身は出さない）', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = await fetchRaw(`/ar/${ID}/broken.js`);
    expect(response.status).toBe(500);
    expect(response.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(await response.text()).toBe('Internal Server Error');
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ code: 'EISDIR' }));
  });

  it('URL や method が無い要求は / の GET として扱う', async () => {
    const handler = createArLanHandler(root);
    const writeHead = vi.fn(() => ({ end }));
    const end = vi.fn();
    await handler({} as never, { writeHead } as never);
    expect(writeHead).toHaveBeenCalledWith(404, { 'content-type': 'text/plain; charset=utf-8' });
    expect(end).toHaveBeenCalledWith('Not Found');
  });

  it('method が無い要求は GET として扱う', async () => {
    const handler = createArLanHandler(root);
    const end = vi.fn();
    const writeHead = vi.fn();
    await handler({ url: `/ar/${ID}/`, headers: {} } as never, { writeHead, end } as never);
    expect(writeHead).toHaveBeenCalledWith(200, expect.anything());
    expect(end).toHaveBeenCalledWith(expect.any(Buffer));
  });

  it('HEAD は本文を渡さない', async () => {
    const handler = createArLanHandler(root);
    const end = vi.fn();
    const writeHead = vi.fn();
    await handler(
      { method: 'HEAD', url: `/ar/${ID}/`, headers: {} } as never,
      {
        writeHead,
        end,
      } as never,
    );
    expect(writeHead).toHaveBeenCalledWith(200, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'accept-ranges': 'bytes',
    });
    expect(end).toHaveBeenCalledWith(undefined);
  });
});

describe('createArLanHandler（部分取得）', () => {
  it('Range に 206 と範囲で応え、全体の取得では部分取得できることを伝える', async () => {
    await writeFile(join(root, ID, 'video-1.mp4'), '0123456789');
    const whole = await fetchRaw(`/ar/${ID}/video-1.mp4`);
    expect(whole.status).toBe(200);
    expect(whole.headers.get('accept-ranges')).toBe('bytes');
    expect(whole.headers.get('content-type')).toBe('video/mp4');
    const part = await fetchRaw(`/ar/${ID}/video-1.mp4`, { headers: { range: 'bytes=2-4' } });
    expect(part.status).toBe(206);
    expect(part.headers.get('content-range')).toBe('bytes 2-4/10');
    expect(await part.text()).toBe('234');
  });
});
