// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mp3File, mp4File } from '../../../../../../test/mediaFiles';
import { makeService } from '../../../../../../test/projectServiceFixture';

const h = vi.hoisted(() => ({ fixture: null as Awaited<ReturnType<typeof makeService>> | null }));
const fx = () => h.fixture as NonNullable<typeof h.fixture>;
vi.mock('../../../../../lib/server/instance', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  projectService: () => h.fixture?.service,
}));

const { POST, dynamic } = await import('./route');
const post = (id: string, body: BodyInit) =>
  POST(new Request('http://x', { method: 'POST', body }), { params: Promise.resolve({ id }) });

function form(file: Blob | string, kind?: string | Blob): FormData {
  const data = new FormData();
  data.append('file', file);
  if (kind !== undefined) data.append('kind', kind);
  return data;
}

const file = (data: Buffer, name: string) => new File([new Uint8Array(data)], name);

beforeEach(async () => {
  h.fixture = await makeService();
});
afterEach(() => h.fixture?.cleanup());

describe('POST /api/projects/<ID>/media', () => {
  it('状態に依存するので、毎回応答を作る（ビルド時に固定しない）', () => {
    expect(dynamic).toBe('force-dynamic');
  });

  it('動画・声を保存し、プロジェクトと保存したものを返す（Claude には送らない）', async () => {
    const { id } = await fx().service.create();
    const clip = mp4File(10);
    const response = await post(id, form(file(clip, 'a.mp4'), 'video'));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(Object.keys(body)).toEqual(['project', 'media']);
    const media = { file: 'video-1.mp4', kind: 'video', bytes: clip.length, seconds: 10 };
    expect(body.media).toEqual(media);
    expect(body.project.media).toEqual([media]);
    expect(body.project.timeline).toEqual([]);
    const voice = await post(id, form(file(mp3File(3), 'a.mp3'), 'audio'));
    expect((await voice.json()).media.file).toBe('audio-1.mp3');
  });

  it('上限を超えるものは 400 で理由を返す', async () => {
    const { id } = await fx().service.create();
    const response = await post(id, form(file(mp4File(70), 'a.mp4'), 'video'));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain('60 秒');
  });

  it('種類が無い・違う、ファイルが無い・フォームでないときは 400', async () => {
    const { id } = await fx().service.create();
    const shape = { error: '送信の形が正しくありません' };
    const clip = file(mp4File(1), 'a.mp4');
    for (const body of [
      form(clip),
      form(clip, 'image'),
      form(clip, new Blob(['video'])),
      form('text', 'video'),
      'not a form',
    ]) {
      const response = await post(id, body);
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual(shape);
    }
  });
});
