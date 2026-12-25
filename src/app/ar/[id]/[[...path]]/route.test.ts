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

  it('書き出していないアップロード画像は、プロジェクトのアセットから返す（編集画面のプレビュー用）', async () => {
    const assets = join(root, 'data', 'projects', ID, 'assets');
    await mkdir(assets, { recursive: true });
    await writeFile(join(assets, 'image-2.png'), 'png-from-assets');
    await writeFile(join(root, 'output', ID, 'image-1.png'), 'png-from-output');
    await writeFile(join(assets, 'image-1.png'), 'old');
    const fromAssets = await get(`/ar/${ID}/image-2.png`);
    expect(fromAssets.status).toBe(200);
    expect(fromAssets.headers.get('content-type')).toBe('image/png');
    expect(await fromAssets.text()).toBe('png-from-assets');
    // 書き出したものがあればそちら
    expect(await (await get(`/ar/${ID}/image-1.png`)).text()).toBe('png-from-output');
    // 画像の名前でないもの・無い画像は 404
    await writeFile(join(assets, 'ar360.js'), 'x');
    expect((await get(`/ar/${ID}/ar360.js`)).status).toBe(404);
    expect((await get(`/ar/${ID}/image-3.jpg`)).status).toBe(404);
    await writeFile(join(assets, 'image-4.jpg'), 'jpg');
    expect((await get(`/ar/${ID}/image-4.jpg`)).headers.get('content-type')).toBe('image/jpeg');
    // ID でないフォルダは読まない
    expect((await get('/ar/x/image-2.png')).status).toBe(404);
    // 番号が 2 桁以上の画像も返す
    await writeFile(join(assets, 'image-12.png'), 'png-12');
    expect(await (await get(`/ar/${ID}/image-12.png`)).text()).toBe('png-12');
    // 粗い画像も返す（正面の向きの見本が使う。background-front.md の R3）
    await writeFile(join(assets, 'image-12-preview.jpg'), 'rough');
    const rough = await get(`/ar/${ID}/image-12-preview.jpg`);
    expect([rough.status, rough.headers.get('content-type')]).toEqual([200, 'image/jpeg']);
    expect(await rough.text()).toBe('rough');
    expect((await get(`/ar/${ID}/image-2-preview.jpg`)).status).toBe(404);
    // /ar/<ID>/ の外や、画像の名前の後ろに続きがあるパスは読まない
    expect((await get(`/x/ar/${ID}/image-2.png`)).status).toBe(404);
    expect((await get(`/ar/${ID}/image-2.png.txt`)).status).toBe(404);
    expect((await get(`/ar/${ID}/image-2.pngx`)).status).toBe(404);
  });

  it('書き出していない景色は、用意した画像から返す（編集画面のプレビュー用。scene-background.md の R11）', async () => {
    const scenes = join(root, 'assets', 'scenes');
    await mkdir(scenes, { recursive: true });
    await writeFile(join(scenes, 'beach-day.jpg'), 'beach');
    await writeFile(join(scenes, 'sakura-day.jpg'), 'sakura');
    await writeFile(join(scenes, 'secret.jpg'), 'x');
    await writeFile(join(scenes, 'secret-preview.jpg'), 'x');
    await writeFile(join(scenes, 'beach-day-preview.jpg'), 'rough beach');
    await writeFile(join(root, 'output', ID, 'scene-sakura-day.jpg'), 'published');
    const beach = await get(`/ar/${ID}/scene-beach-day.jpg`);
    expect(beach.status).toBe(200);
    expect(beach.headers.get('content-type')).toBe('image/jpeg');
    expect(beach.headers.get('cache-control')).toBe('private, max-age=3600');
    expect(await beach.text()).toBe('beach');
    // 粗い景色も同じ（scene-fast-preview.md の R7）
    const rough = await get(`/ar/${ID}/scene-beach-day-preview.jpg`);
    expect(rough.status).toBe(200);
    expect(rough.headers.get('content-type')).toBe('image/jpeg');
    expect(rough.headers.get('cache-control')).toBe('private, max-age=3600');
    expect(await rough.text()).toBe('rough beach');
    // 書き出したものがあればそちら
    expect(await (await get(`/ar/${ID}/scene-sakura-day.jpg`)).text()).toBe('published');
    // 一覧に無い景色・ID でないフォルダ・違う場所は 404
    for (const path of [
      `/ar/${ID}/scene-secret.jpg`,
      `/ar/${ID}/scene-secret-preview.jpg`,
      '/ar/x/scene-beach-day.jpg',
      '/ar/x/scene-beach-day-preview.jpg',
      `/xx/${ID}/scene-beach-day.jpg`,
      `/ar/${ID}/x/scene-beach-day.jpg`,
      `/ar/${ID}/scene-beach-day.jpg/x`,
    ]) {
      expect((await get(path)).status, path).toBe(404);
    }
  });

  it('書き出していない動画・声も、プロジェクトのアセットから返す（3D の編集画面のプレビュー用。R17）', async () => {
    const assets = join(root, 'data', 'projects', ID, 'assets');
    await mkdir(assets, { recursive: true });
    await writeFile(join(assets, 'video-2.mp4'), '0123456789');
    await writeFile(join(assets, 'audio-1.mp3'), 'mp3');
    const clip = await get(`/ar/${ID}/video-2.mp4`);
    expect(clip.status).toBe(200);
    expect(clip.headers.get('content-type')).toBe('video/mp4');
    expect(await clip.text()).toBe('0123456789');
    const voice = await get(`/ar/${ID}/audio-1.mp3`);
    expect(voice.headers.get('content-type')).toBe('audio/mpeg');
    expect(await voice.text()).toBe('mp3');
    // 動画は途中から読む（Range）にも応える
    const part = await GET(
      new Request(`http://localhost:3000/ar/${ID}/video-2.mp4`, {
        headers: { range: 'bytes=2-4' },
      }),
    );
    expect(part.status).toBe(206);
    expect(await part.text()).toBe('234');
    expect((await get(`/ar/${ID}/video-3.mp4`)).status).toBe(404);
    expect((await get(`/ar/${ID}/video-0.mp4`)).status).toBe(404);
  });

  it('アセットを読めないとき（無い以外）は投げる', async () => {
    await mkdir(join(root, 'data', 'projects', ID, 'assets', 'image-5.png'), { recursive: true });
    await expect(get(`/ar/${ID}/image-5.png`)).rejects.toThrow();
  });
});

describe('GET /ar/<ID>/...（部分取得）', () => {
  it('Range に 206 と範囲で応え、満たせない範囲は本文なしの 416', async () => {
    await writeFile(join(root, 'output', ID, 'video-1.mp4'), '0123456789');
    const range = (value: string) =>
      GET(new Request(`http://localhost:3000/ar/${ID}/video-1.mp4`, { headers: { range: value } }));
    const part = await range('bytes=-3');
    expect(part.status).toBe(206);
    expect(part.headers.get('content-type')).toBe('video/mp4');
    expect(part.headers.get('content-range')).toBe('bytes 7-9/10');
    expect(part.headers.get('accept-ranges')).toBe('bytes');
    expect(await part.text()).toBe('789');
    const none = await range('bytes=20-');
    expect(none.status).toBe(416);
    expect(none.headers.get('content-range')).toBe('bytes */10');
    expect(await none.text()).toBe('');
  });
});
