// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeService } from '../../../../../../test/projectServiceFixture';

const h = vi.hoisted(() => ({ fixture: null as Awaited<ReturnType<typeof makeService>> | null }));
const fx = () => h.fixture as NonNullable<typeof h.fixture>;
vi.mock('../../../../../lib/server/instance', () => ({ projectService: () => h.fixture?.service }));

const { POST, dynamic } = await import('./route');
const post = (id: string, body?: string) =>
  POST(new Request('http://x', { method: 'POST', body }), { params: Promise.resolve({ id }) });

beforeEach(async () => {
  h.fixture = await makeService();
});
afterEach(() => h.fixture?.cleanup());

describe('POST /api/projects/<ID>/restore', () => {
  it('状態に依存するので、毎回応答を作る（ビルド時に固定しない）', () => {
    expect(dynamic).toBe('force-dynamic');
  });

  it('形の崩れた本文は 400 でサービスに渡さない', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { id } = await fx().service.create('starHunt');
    const restore = vi.spyOn(fx().service, 'restore');
    for (const body of [undefined, '{', '{"version":0}']) {
      const response = await post(id, body);
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: '送信の形が正しくありません' });
    }
    expect(restore).not.toHaveBeenCalled();
  });

  it('戻したプロジェクトを返し、戻せなければサービスのステータスと文言を返す', async () => {
    const { id, config } = await fx().service.create('starHunt');
    await fx().service.edit(id, {
      target: 'lp',
      baseVersion: 1,
      config: { ...config, title: '星の店' },
    });
    const response = await post(id, '{"version":1}');
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ project: { config, publishedVersion: 3 } });
    const stale = await post(id, '{"version":2,"baseVersion":2}');
    expect(stale.status).toBe(409);
    expect(await stale.json()).toEqual({
      error: 'この後に内容が変わったため、戻しませんでした。戻す版を選んでください',
    });
    const missing = await post(id, '{"version":9}');
    expect(missing.status).toBe(400);
    expect(await missing.json()).toEqual({ error: 'このバージョンはもう残っていません' });
  });
});
