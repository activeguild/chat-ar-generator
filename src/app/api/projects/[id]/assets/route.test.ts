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
const upload = (id: string, body: BodyInit) =>
  POST(new Request('http://x', { method: 'POST', body }), { params: Promise.resolve({ id }) });

function form(file: Blob | string, questionId?: string | Blob): FormData {
  const data = new FormData();
  data.append('file', file);
  if (questionId !== undefined) data.append('questionId', questionId);
  return data;
}

beforeEach(async () => {
  h.fixture = await makeService();
});
afterEach(() => h.fixture?.cleanup());

describe('POST /api/projects/<ID>/assets', () => {
  it('状態に依存するので、毎回応答を作る（ビルド時に固定しない）', () => {
    expect(dynamic).toBe('force-dynamic');
  });

  it('画像を保存し、プロジェクトを返す', async () => {
    const { id } = await fx().service.create();
    const data = png(300, 200);
    const response = await upload(id, form(new File([new Uint8Array(data)], 'pano.png')));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(Object.keys(body)).toEqual(['project']);
    expect(body.project.uploads).toEqual([
      { file: 'image-1.png', width: 300, height: 200, bytes: data.length },
    ]);
  });

  it('questionId を付けると画像のカードへの回答として扱い、出ていない質問なら 400', async () => {
    const { id } = await fx().service.create();
    const file = () => new File([new Uint8Array(png(300, 200))], 'a.png');
    const response = await upload(id, form(file(), 'toolu_none'));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'この質問にはもう答えられません' });
    // 文字でない questionId は付いていないものとして扱う
    const ok = await upload(id, form(file(), new Blob(['toolu_none'])));
    expect(ok.status).toBe(200);
  });

  it('主な色を付けると一緒に保存する。形が違えば色だけを捨てて受け付ける（image-colors.md の R4）', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { id } = await fx().service.create();
    const send = async (colors: string) => {
      const body = form(new File([new Uint8Array(png(300, 200))], 'a.png'));
      body.append('colors', colors);
      const response = await upload(id, body);
      expect(response.status).toBe(200);
      return (await response.json()).project.uploads.at(-1);
    };
    const colors = { main: [{ color: '#D7263D', share: 100 }], edge: '#D7263D' };
    expect(await send(JSON.stringify(colors))).toMatchObject({ file: 'image-1.png', colors });
    const bad = [
      '{"main":[{"color":"red","share":1}]}',
      '{"main":[{"color":"#D7263D","share":101}]}',
      JSON.stringify({ main: Array(13).fill(colors.main[0]) }),
      'red',
    ];
    for (const value of bad) expect(await send(value)).not.toHaveProperty('colors');
    expect(log).toHaveBeenCalledTimes(bad.length);
  });

  it('ファイルが無い・フォームでない・画像でないときは 400', async () => {
    const { id } = await fx().service.create();
    const bad = { error: 'JPEG か PNG の 10 MB 以下の画像を選んでください' };
    for (const body of [form('text'), 'not a form', form(new File(['GIF89a'], 'a.gif'))]) {
      const response = await upload(id, body);
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual(bad);
    }
  });

  it('粗い画像を付けると一緒に保存する。ファイルでなければ付いていないものとして扱う（scene-fast-preview.md）', async () => {
    const { id } = await fx().service.create();
    const body = form(new File([new Uint8Array(png(4096, 2048))], 'a.png'));
    body.append('preview', new Blob([new Uint8Array(jpeg(640, 320))]));
    const response = await upload(id, body);
    expect((await response.json()).project.uploads).toEqual([
      { file: 'image-1.png', width: 4096, height: 2048, bytes: 33, preview: true },
    ]);
    const text = form(new File([new Uint8Array(png(4096, 2048))], 'a.png'));
    text.append('preview', 'rough');
    const second = await (await upload(id, text)).json();
    expect(second.project.uploads[1]).not.toHaveProperty('preview');
  });
});
