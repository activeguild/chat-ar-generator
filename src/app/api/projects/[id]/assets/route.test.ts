// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeService, png } from '../../../../../../test/projectServiceFixture';

const h = vi.hoisted(() => ({ fixture: null as Awaited<ReturnType<typeof makeService>> | null }));
const fx = () => h.fixture as NonNullable<typeof h.fixture>;
vi.mock('../../../../../lib/server/instance', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  projectService: () => h.fixture?.service,
}));

const { POST, dynamic } = await import('./route');
const upload = (id: string, body: BodyInit) =>
  POST(new Request('http://x', { method: 'POST', body }), { params: Promise.resolve({ id }) });

function form(file: Blob | string): FormData {
  const data = new FormData();
  data.append('file', file);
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

  it('画像を保存し、注意とプロジェクトを返す', async () => {
    const { id } = await fx().service.create();
    const response = await upload(id, form(new File([new Uint8Array(png(300, 200))], 'pano.png')));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.warning).toBe('横:縦が 2:1 ではないため、ゆがんで見える場合があります');
    expect(body.project.uploads).toEqual([{ file: 'pano-1.png', width: 300, height: 200 }]);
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
});
