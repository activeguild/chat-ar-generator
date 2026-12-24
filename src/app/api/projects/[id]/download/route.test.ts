// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { editConfig } from '../../../../../../test/editConfig';
import { makeService } from '../../../../../../test/projectServiceFixture';
import { renderArPage } from '../../../../../lib/ar/page';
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

const { GET, POST, dynamic } = await import('./route');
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
function markPublished(
  config?: Ar360Config,
  state: { waiting?: boolean; publishedVersion?: number } = {},
) {
  const real = fx().service.get;
  vi.spyOn(fx().service, 'get').mockImplementation(async (target) => {
    const result = await real(target);
    if (!result.ok) return result;
    const value = { ...result.value, publishedVersion: 1, ...state };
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

describe('POST /api/projects/<ID>/download（カードを付ける）', () => {
  // 先頭だけの PNG（幅 1200・高さ 630）。中身を読むのは imageInfo だけ
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]),
    Buffer.from('IHDR'),
    Buffer.from([0, 0, 0x04, 0xb0, 0, 0, 0x02, 0x76]),
  ]);
  const card = {
    url: 'https://example.com/ar',
    version: 1,
    withPicture: true,
    image: `data:image/png;base64,${png.toString('base64')}`,
  };
  const post = (id: string, body: string = JSON.stringify(card)) =>
    POST(new Request('http://localhost:3000/api/projects/x/download', { method: 'POST', body }), {
      params: Promise.resolve({ id }),
    });
  const config = { ...editConfig, title: '星空の宝さがし', description: '公園で探そう' };
  const PAGE = renderArPage(config);
  const READ = `
import sys, zipfile, json
with zipfile.ZipFile(sys.argv[1]) as z:
    assert z.testzip() is None
    print(json.dumps({i.filename: z.read(i).hex() for i in z.infolist()}))
`;

  async function publish() {
    const { id } = await fx().service.create();
    const out = fx().service.outputDir(id);
    await mkdir(out, { recursive: true });
    await writeFile(join(out, 'index.html'), PAGE);
    await writeFile(join(out, 'ar360.js'), 'run()');
    return { id, out };
  }

  async function unzip(response: Response): Promise<Record<string, Buffer>> {
    const path = join(fx().root, 'got.zip');
    await writeFile(path, Buffer.from(await response.arrayBuffer()));
    const files = JSON.parse(
      execFileSync('python3', ['-I', '-c', READ, path], { encoding: 'utf8' }),
    ) as Record<string, string>;
    return Object.fromEntries(
      Object.entries(files).map(([name, hex]) => [name, Buffer.from(hex, 'hex')]),
    );
  }

  it('画像と、head にカードの情報を足した index.html を入れる。書き出したフォルダと GET は変えない', async () => {
    const { id, out } = await publish();
    markPublished(config);
    const response = await post(id);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/zip');
    expect(response.headers.get('content-disposition')).toBe(
      `attachment; filename="ar-${id}-card.zip"`,
    );
    const files = await unzip(response);
    expect(Object.keys(files)).toEqual(['ar360.js', 'index.html', 'share-card.png', 'README.txt']);
    expect(files['share-card.png']?.equals(png)).toBe(true);
    expect(files['ar360.js']?.toString()).toBe('run()');
    const html = files['index.html']?.toString('utf8');
    expect(html).toContain('<meta property="og:title" content="星空の宝さがし">');
    expect(html).toContain('<meta property="og:description" content="公園で探そう">');
    expect(html).toContain(
      '<meta property="og:image" content="https://example.com/ar/share-card.png">',
    );
    expect(files['README.txt']?.equals(arReadme(config, 'https://example.com/ar/'))).toBe(true);

    expect(await readdir(out)).toEqual(['ar360.js', 'index.html']);
    expect(await readFile(join(out, 'index.html'), 'utf8')).toBe(PAGE);
    const plain = await unzip(await get(id));
    expect(Object.keys(plain)).toEqual(['ar360.js', 'index.html', 'README.txt']);
    expect(plain['index.html']?.toString()).toBe(PAGE);
  });

  it('AR ページが保存した設定と違う（返答の途中でサーバーが止まった）・設定が無いなら 409', async () => {
    const { id } = await publish();
    for (const saved of [{ ...config, title: '前のタイトル' }, undefined]) {
      markPublished(saved);
      const response = await post(id);
      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({
        error: 'AR ページと保存した設定が食い違っています。設定をもう一度書き出してください',
      });
      vi.restoreAllMocks();
    }
  });

  it('背景だけが AR ページと違うとき、絵を入れたカードは 409、絵の無いカードは渡す', async () => {
    const { id } = await publish();
    markPublished({ ...config, background: { type: 'scene', scene: 'sakura-day' } });
    const refused = await post(id);
    expect(refused.status).toBe(409);
    expect(await refused.json()).toEqual({
      error: 'AR ページと保存した設定が食い違っています。設定をもう一度書き出してください',
    });
    const plain = await post(id, JSON.stringify({ ...card, withPicture: false }));
    expect(plain.status).toBe(200);
    expect(Object.keys(await unzip(plain))).toContain('share-card.png');
  });

  it('形の違う本文・読めない本文は 400', async () => {
    const { id } = await publish();
    markPublished();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const body of [JSON.stringify({ ...card, url: 'http://example.com/' }), '{']) {
      const response = await post(id, body);
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: '送信の形が正しくありません' });
    }
    expect(log).toHaveBeenCalledTimes(1);
  });

  it('返答待ちの間は、設定より先に AR ページが新しくなっていることがあるので 409。GET は返す', async () => {
    const { id } = await publish();
    markPublished(undefined, { waiting: true });
    const response = await post(id);
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error:
        '返答を待っている間は、カードを付けられません。返答が届いてから、もう一度お試しください',
    });
    expect((await get(id)).status).toBe(200);
  });

  it('画像を作った後に AR が作り直されていたら（版が違えば）409', async () => {
    const { id } = await publish();
    markPublished(undefined, { publishedVersion: 2 });
    const response = await post(id);
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: 'AR が作り直されました。このページを開き直して、カードを作り直してください',
    });
  });

  it.each([
    [{ waiting: true }, /返答を待っている間は/],
    [{ publishedVersion: 2 }, /AR が作り直されました/],
  ])('フォルダを読んでいる間に変わった（%o）ときも 409', async (changed, message) => {
    const { id } = await publish();
    markPublished(config);
    const before = await fx().service.get(id);
    if (!before.ok) throw new Error('読めません');
    vi.spyOn(fx().service, 'get')
      .mockResolvedValueOnce(before)
      .mockResolvedValueOnce({ ok: true, value: { ...before.value, ...changed } });
    const response = await post(id);
    expect(response.status).toBe(409);
    expect(((await response.json()) as { error: string }).error).toMatch(message);
  });

  it('フォルダを読んでいる間に読めなくなったら、その理由を返す', async () => {
    const { id } = await publish();
    markPublished();
    const published = await fx().service.get(id);
    vi.spyOn(fx().service, 'get')
      .mockResolvedValueOnce(published)
      .mockResolvedValueOnce({ ok: false, status: 404, error: 'プロジェクトが見つかりません' });
    const response = await post(id);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'プロジェクトが見つかりません' });
  });

  it('まだ書き出していなければ、GET と同じ 404', async () => {
    const { id } = await publish();
    const response = await post(id);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'まだ AR ページを書き出していません' });
  });
});
