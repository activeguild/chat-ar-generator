// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { editConfig } from '../../../../../../test/editConfig';
import { makeService } from '../../../../../../test/projectServiceFixture';
import type { Ar360Config } from '../../../../../lib/ar360/config';
import { arReadme } from '../../../../../lib/server/arReadme';

const h = vi.hoisted(() => ({
  fixture: null as Awaited<ReturnType<typeof makeService>> | null,
  busy: false,
}));
const fx = () => h.fixture as NonNullable<typeof h.fixture>;
vi.mock('../../../../../lib/server/instance', () => ({ projectService: () => h.fixture?.service }));
vi.mock('../../../../../lib/server/arZip', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../../lib/server/arZip')>();
  return {
    readPublishedFolder: (dir: string, published: boolean) =>
      h.busy
        ? Promise.resolve({ kind: 'busy' })
        : actual.readPublishedFolder(dir, published, async () => {}),
  };
});

const { GET, dynamic } = await import('./route');
const get = (id: string) =>
  GET(new Request('http://localhost:3000/api/projects/x/download'), {
    params: Promise.resolve({ id }),
  });

beforeEach(async () => {
  h.busy = false;
  h.fixture = await makeService();
});
afterEach(() => h.fixture?.cleanup());

/** 書き出したことがある（保存した版が 1）ことにする。config を渡せば、その設定を保存したことにする */
function markPublished(config?: Ar360Config) {
  const real = fx().service.get;
  vi.spyOn(fx().service, 'get').mockImplementation(async (target) => {
    const result = await real(target);
    if (!result.ok) return result;
    const value = { ...result.value, publishedVersion: 1 };
    return { ok: true, value: config === undefined ? value : { ...value, config } };
  });
}

const LIST = `
import sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
    assert z.testzip() is None
    for i in z.infolist(): print(i.filename + "=" + z.read(i).decode())
`;

describe('GET /api/projects/<ID>/download', () => {
  it('状態に依存するので、毎回応答を作る（ビルド時に固定しない）', () => {
    expect(dynamic).toBe('force-dynamic');
  });

  it('書き出したフォルダを ar-<ID>.zip として返す', async () => {
    const { id } = await fx().service.create();
    const out = fx().service.outputDir(id);
    await mkdir(out, { recursive: true });
    await writeFile(join(out, 'index.html'), '<html>');
    await writeFile(join(out, 'ar360.js'), 'run()');
    markPublished();
    const response = await get(id);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/zip');
    expect(response.headers.get('content-disposition')).toBe(`attachment; filename="ar-${id}.zip"`);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const path = join(fx().root, 'got.zip');
    await writeFile(path, Buffer.from(await response.arrayBuffer()));
    expect(execFileSync('python3', ['-I', '-c', LIST, path], { encoding: 'utf8' })).toBe(
      `ar360.js=run()\nindex.html=<html>\nREADME.txt=${arReadme(null).toString('utf8')}\n`,
    );
  });

  it('置き方の説明 README.txt は、保存した設定（タイトル・種類）から作り、書き出したフォルダには書かない', async () => {
    const { id } = await fx().service.create();
    const out = fx().service.outputDir(id);
    await mkdir(out, { recursive: true });
    await writeFile(join(out, 'index.html'), '<html>');
    markPublished({ ...editConfig, title: '星空の宝さがし' });
    const response = await get(id);
    const path = join(fx().root, 'got.zip');
    await writeFile(path, Buffer.from(await response.arrayBuffer()));
    const readme = arReadme({ ...editConfig, title: '星空の宝さがし' }).toString('utf8');
    expect(readme).toContain('星空の宝さがし');
    expect(execFileSync('python3', ['-I', '-c', LIST, path], { encoding: 'utf8' })).toBe(
      `index.html=<html>\nREADME.txt=${readme}\n`,
    );
    expect(await readdir(out)).toEqual(['index.html']);
  });

  it('まだ書き出していない（保存した版が 0）プロジェクトは、フォルダがあっても 404', async () => {
    const { id } = await fx().service.create();
    const out = fx().service.outputDir(id);
    await mkdir(out, { recursive: true });
    await writeFile(join(out, 'index.html'), '<html>');
    const response = await get(id);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'まだ AR ページを書き出していません' });
  });

  it('書き出したことがあるのにフォルダが無いまま（消えた）なら、書き出し直しを促す 404', async () => {
    const { id } = await fx().service.create();
    markPublished();
    const response = await get(id);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      error: '書き出した AR ページが見つかりません。設定をもう一度書き出してください',
    });
  });

  it('書き出しの入れ替え中で読めなければ 409', async () => {
    const { id } = await fx().service.create();
    h.busy = true;
    const response = await get(id);
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: 'AR ページを書き出している途中です。少し待ってからもう一度ダウンロードしてください',
    });
  });

  it('無いプロジェクトは 404', async () => {
    const response = await get('00000000-0000-4000-8000-000000000000');
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'プロジェクトが見つかりません' });
  });
});
