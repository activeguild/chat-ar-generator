// @vitest-environment node
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type ArFile, fileResponse, readArFile } from './arFiles';

const ID = '11111111-1111-4111-8111-111111111111';
let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'ar-files-'));
  await mkdir(join(root, ID));
  for (const [name, body] of [
    ['index.html', '<p>ar</p>'],
    ['ar360.js', 'js'],
    ['ar360.css', 'css'],
    ['pano.png', 'png'],
    ['pano.jpg', 'jpg'],
    ['image-12.png', 'png12'],
    ['notes.md', 'md'],
    ['three.module.js', 'module'],
    ['a.b-c.js', 'x'],
  ]) {
    await writeFile(join(root, ID, name as string), body as string);
  }
});
afterEach(() => rm(root, { recursive: true, force: true }));

describe('readArFile', () => {
  it('/ar/<ID>/ は index.html', async () => {
    expect(await readArFile(root, `/ar/${ID}/`)).toEqual({
      kind: 'file',
      type: 'text/html; charset=utf-8',
      body: Buffer.from('<p>ar</p>'),
    });
  });

  it('アップロードした画像（image-<番号>.png）を返す', async () => {
    expect(await readArFile(root, `/ar/${ID}/image-12.png`)).toEqual({
      kind: 'file',
      type: 'image/png',
      body: Buffer.from('png12'),
    });
  });

  it('/ar/<ID> は末尾に / を付けた場所へ移す', async () => {
    expect(await readArFile(root, `/ar/${ID}`)).toEqual({
      kind: 'redirect',
      location: `/ar/${ID}/`,
    });
  });

  it.each([
    ['ar360.js', 'text/javascript; charset=utf-8', 'js'],
    ['ar360.css', 'text/css; charset=utf-8', 'css'],
    ['pano.png', 'image/png', 'png'],
    ['pano.jpg', 'image/jpeg', 'jpg'],
    ['index.html', 'text/html; charset=utf-8', '<p>ar</p>'],
    ['three.module.js', 'text/javascript; charset=utf-8', 'module'],
  ])('%s を種類つきで返す', async (name, type, body) => {
    expect(await readArFile(root, `/ar/${ID}/${name}`)).toEqual({
      kind: 'file',
      type,
      body: Buffer.from(body),
    });
  });

  it.each([
    ['/ar の外', '/api/projects'],
    ['/ar だけ', '/ar/'],
    ['ID でない', '/ar/abc/index.html'],
    ['ID でない（末尾の / なし）', '/ar/abc'],
    ['無いファイル', `/ar/${ID}/three.core.js`],
    ['無いプロジェクト', '/ar/22222222-2222-4222-8222-222222222222/'],
    ['知らない種類', `/ar/${ID}/notes.md`],
    ['フォルダの外', `/ar/${ID}/..`],
    ['エンコードしたフォルダの外', `/ar/${ID}/..%2Fpackage.json`],
    ['下の階層', `/ar/${ID}/a/index.html`],
    ['大文字', `/ar/${ID}/INDEX.html`],
    ['拡張子なし', `/ar/${ID}/index`],
    ['名前の途中に使えない文字', `/ar/${ID}/a.b-c.js`],
    ['前に余計な文字', `/x/ar/${ID}/`],
    ['フォルダの下のファイル', `/ar/${ID}/pano.png/x`],
    ['- で始まる名前', `/ar/${ID}/-pano.png`],
    ['- が続く名前', `/ar/${ID}/pano--1.png`],
  ])('%s は notFound', async (_label, pathname) => {
    expect(await readArFile(root, pathname)).toEqual({ kind: 'notFound' });
  });

  it('用意した景色だけ、ブラウザに持たせてよい印を付ける', async () => {
    const body = Buffer.from('x');
    await writeFile(join(root, ID, 'scene-sakura-day.jpg'), body);
    await writeFile(join(root, ID, 'image-1.jpg'), body);
    const type = 'image/jpeg';
    const scene = await readArFile(root, `/ar/${ID}/scene-sakura-day.jpg`);
    await writeFile(join(root, ID, 'scene-sakura-day-preview.jpg'), body);
    expect(await readArFile(root, `/ar/${ID}/scene-sakura-day-preview.jpg`)).toEqual(scene);
    expect(scene).toEqual({ kind: 'file', type, body, cache: 'private, max-age=3600' });
    expect(fileResponse(scene as Extract<ArFile, { kind: 'file' }>, null).headers).toMatchObject({
      'cache-control': 'private, max-age=3600',
    });
    const image = await readArFile(root, `/ar/${ID}/image-1.jpg`);
    expect(image).toEqual({ kind: 'file', type, body });
  });

  it('読めないとき（ENOENT 以外）は投げる', async () => {
    await mkdir(join(root, ID, 'broken.js'));
    await expect(readArFile(root, `/ar/${ID}/broken.js`)).rejects.toThrow(/EISDIR/);
  });
});

describe('readArFile（画像トラッキングの素材）', () => {
  it.each([
    ['video-1.mp4', 'video/mp4'],
    ['audio-2.mp3', 'audio/mpeg'],
    ['target.json', 'application/json; charset=utf-8'],
    ['image-1-guide.png', 'image/png'],
    ['8thwall-licenses.txt', 'text/plain; charset=utf-8'],
  ])('%s を %s で返す', async (name, type) => {
    await writeFile(join(root, ID, name), 'x');
    expect(await readArFile(root, `/ar/${ID}/${name}`)).toEqual({
      kind: 'file',
      type,
      body: Buffer.from('x'),
    });
  });
});

describe('fileResponse', () => {
  const file = { type: 'video/mp4', body: Buffer.from('0123456789') };
  const base = {
    'content-type': 'video/mp4',
    'cache-control': 'no-store',
    'accept-ranges': 'bytes',
  };

  it('Range が無ければ全体を 200 で返し、部分取得できることを伝える', () => {
    expect(fileResponse(file, null)).toEqual({ status: 200, headers: base, body: file.body });
  });

  it.each([
    ['bytes=0-1', 0, 1],
    ['bytes=2-', 2, 9],
    ['bytes=-3', 7, 9],
    ['bytes=8-100', 8, 9],
    ['bytes=9-9', 9, 9],
  ])('%s は %i〜%i バイト目を 206 で返す', (range, start, end) => {
    expect(fileResponse(file, range)).toEqual({
      status: 206,
      headers: { ...base, 'content-range': `bytes ${start}-${end}/10` },
      body: file.body.subarray(start, end + 1),
    });
  });

  it.each(['bytes=10-', 'bytes=5-4', 'bytes=-0'])('満たせない範囲（%s）は 416', (range) => {
    expect(fileResponse(file, range)).toEqual({
      status: 416,
      headers: { ...base, 'content-range': 'bytes */10' },
      body: Buffer.alloc(0),
    });
  });

  it.each(['items=0-1', 'bytes=0-1,3-4', 'bytes=a-b', 'bytes=-'])(
    '読めない・複数の範囲（%s）は無視して全体を返す',
    (range) => {
      expect(fileResponse(file, range).status).toBe(200);
    },
  );
});
