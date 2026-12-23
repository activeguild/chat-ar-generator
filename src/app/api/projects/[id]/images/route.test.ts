// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { jpeg, makeService, png } from '../../../../../../test/projectServiceFixture';

const h = vi.hoisted(() => ({ fixture: null as Awaited<ReturnType<typeof makeService>> | null }));
const fx = () => h.fixture as NonNullable<typeof h.fixture>;
vi.mock('../../../../../lib/server/instance', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  projectService: () => h.fixture?.service,
}));

const { POST, dynamic } = await import('./route');
const post = (id: string, body: BodyInit) =>
  POST(new Request('http://x', { method: 'POST', body }), { params: Promise.resolve({ id }) });

function form(file: Blob | string, purpose?: string | Blob): FormData {
  const data = new FormData();
  data.append('file', file);
  if (purpose !== undefined) data.append('purpose', purpose);
  return data;
}

const file = (w: number, h: number) => new File([new Uint8Array(png(w, h))], 'a.png');

beforeEach(async () => {
  h.fixture = await makeService();
});
afterEach(() => h.fixture?.cleanup());

describe('POST /api/projects/<ID>/images', () => {
  it('状態に依存するので、毎回応答を作る（ビルド時に固定しない）', () => {
    expect(dynamic).toBe('force-dynamic');
  });

  it('画像を保存し、プロジェクトと保存した画像を返す（Claude には送らない）', async () => {
    const { id } = await fx().service.create();
    const response = await post(id, form(file(300, 200), 'lp'));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(Object.keys(body)).toEqual(['project', 'image']);
    const image = { file: 'image-1.png', width: 300, height: 200, bytes: 33 };
    expect(body.image).toEqual(image);
    expect(body.project.uploads).toEqual([image]);
    expect(body.project.timeline).toEqual([]);
  });

  it('使い道で上限が変わる（LP は 4096×4096 まで、背景は 8192×4096 まで）', async () => {
    const { id } = await fx().service.create();
    const lp = await post(id, form(file(5000, 2000), 'lp'));
    expect(lp.status).toBe(400);
    expect(await lp.json()).toEqual({
      error: 'LP の画像は JPEG か PNG の 5 MB 以下・4096×4096 画素以下にしてください',
    });
    expect((await post(id, form(file(5000, 2000), 'background'))).status).toBe(200);
  });

  it('使い道が無い・違う、ファイルが無い・フォームでないときは 400', async () => {
    const { id } = await fx().service.create();
    const shape = { error: '送信の形が正しくありません' };
    for (const body of [
      form(file(2, 1)),
      form(file(2, 1), 'icon'),
      form(file(2, 1), new Blob(['lp'])),
      form('text', 'lp'),
      'not a form',
    ]) {
      const response = await post(id, body);
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual(shape);
    }
  });

  it('粗い画像を付けると一緒に保存する。ファイルでなければ付いていないものとして扱う（scene-fast-preview.md）', async () => {
    const { id } = await fx().service.create();
    const body = form(file(4096, 2048), 'background');
    body.append('preview', new Blob([new Uint8Array(jpeg(640, 320))]));
    const response = await post(id, body);
    expect((await response.json()).project.uploads).toEqual([
      { file: 'image-1.png', width: 4096, height: 2048, bytes: 33, preview: true },
    ]);
    const text = form(file(4096, 2048), 'background');
    text.append('preview', 'rough');
    const second = await (await post(id, text)).json();
    expect(second.project.uploads[1]).not.toHaveProperty('preview');
  });
});
