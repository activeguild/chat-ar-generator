// @vitest-environment node
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeService } from '../../../../../test/projectServiceFixture';

const h = vi.hoisted(() => ({ fixture: null as Awaited<ReturnType<typeof makeService>> | null }));
vi.mock('../../../../lib/server/instance', () => ({ projectService: () => h.fixture?.service }));

const { GET } = await import('./route');
const ID = '11111111-1111-4111-8111-111111111111';
const get = (url: string, id: string, path?: string[]) =>
  GET(new Request(`http://localhost:3000${url}`), { params: Promise.resolve({ id, path }) });

let dir: string;
beforeEach(async () => {
  h.fixture = await makeService();
  dir = h.fixture.service.outputDir(ID);
  await mkdir(dir, { recursive: true });
  for (const [name, body] of [
    ['index.html', '<p>ar</p>'],
    ['ar360.js', 'js'],
    ['ar360.css', 'css'],
    ['pano.png', 'png'],
    ['pano.jpg', 'jpg'],
  ]) {
    await writeFile(join(dir, name as string), body as string);
  }
});
afterEach(() => h.fixture?.cleanup());

describe('GET /ar/<ID>/...', () => {
  it('/ar/<ID>/ は index.html を返す。キャッシュさせない', async () => {
    const response = await get(`/ar/${ID}/`, ID);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.text()).toBe('<p>ar</p>');
  });

  it('/ar/<ID> は末尾に / を付けた URL へ移す', async () => {
    const response = await get(`/ar/${ID}`, ID);
    expect(response.status).toBe(308);
    expect(response.headers.get('location')).toBe(`http://localhost:3000/ar/${ID}/`);
  });

  it.each([
    ['ar360.js', 'text/javascript; charset=utf-8', 'js'],
    ['ar360.css', 'text/css; charset=utf-8', 'css'],
    ['pano.png', 'image/png', 'png'],
    ['pano.jpg', 'image/jpeg', 'jpg'],
    ['index.html', 'text/html; charset=utf-8', '<p>ar</p>'],
  ])('%s を種類つきで返す', async (name, type, body) => {
    const response = await get(`/ar/${ID}/${name}`, ID, [name]);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe(type);
    expect(await response.text()).toBe(body);
  });

  it.each([
    ['ID でない', 'abc', ['index.html']],
    ['無いファイル', ID, ['three.core.js']],
    ['知らない種類', ID, ['notes.txt']],
    ['フォルダの外', ID, ['..']],
    ['下の階層', ID, ['a', 'index.html']],
    ['大文字', ID, ['INDEX.html']],
    ['拡張子なし', ID, ['index']],
  ])('%s は 404', async (_label, id, path) => {
    const response = await get(`/ar/${id}/${path.join('/')}`, id, path);
    expect(response.status).toBe(404);
    expect(response.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(await response.text()).toBe('Not Found');
  });

  it('読めないとき（ENOENT 以外）は投げる', async () => {
    await mkdir(join(dir, 'broken.js'));
    await expect(get(`/ar/${ID}/broken.js`, ID, ['broken.js'])).rejects.toThrow();
  });

  it('書き出す前のプロジェクトは 404', async () => {
    const response = await get(
      '/ar/22222222-2222-4222-8222-222222222222/',
      '22222222-2222-4222-8222-222222222222',
    );
    expect(response.status).toBe(404);
  });
});
