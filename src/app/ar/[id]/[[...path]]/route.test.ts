// @vitest-environment node
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dynamic, GET } from './route';

const ID = '11111111-1111-4111-8111-111111111111';
const get = (path: string) => GET(new Request(`http://localhost:3000${path}`));
let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'ar-route-'));
  await mkdir(join(root, 'output', ID), { recursive: true });
  await writeFile(join(root, 'output', ID, 'index.html'), '<p>ar</p>');
  vi.spyOn(process, 'cwd').mockReturnValue(root);
});
afterEach(() => rm(root, { recursive: true, force: true }));

describe('GET /ar/<ID>/...', () => {
  it('状態に依存するので、毎回応答を作る（ビルド時に固定しない）', () => {
    expect(dynamic).toBe('force-dynamic');
  });

  it('作業フォルダの output/<ID>/ のファイルを返し、キャッシュさせない', async () => {
    const response = await get(`/ar/${ID}/`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.text()).toBe('<p>ar</p>');
  });

  it('/ar/<ID> は 308 で末尾に / を付けた URL へ移す', async () => {
    const response = await get(`/ar/${ID}`);
    expect(response.status).toBe(308);
    expect(response.headers.get('location')).toBe(`http://localhost:3000/ar/${ID}/`);
  });

  it('無いものは 404 の文字', async () => {
    const response = await get(`/ar/${ID}/ar360.js`);
    expect(response.status).toBe(404);
    expect(response.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(await response.text()).toBe('Not Found');
  });
});
