// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeService } from '../../../../../../test/projectServiceFixture';

const h = vi.hoisted(() => ({ fixture: null as Awaited<ReturnType<typeof makeService>> | null }));
const fx = () => h.fixture as NonNullable<typeof h.fixture>;
vi.mock('../../../../../lib/server/instance', () => ({ projectService: () => h.fixture?.service }));

const { POST, dynamic } = await import('./route');
const post = (id: string, body: string) =>
  POST(new Request('http://x', { method: 'POST', body }), { params: Promise.resolve({ id }) });

beforeEach(async () => {
  h.fixture = await makeService();
});
afterEach(() => h.fixture?.cleanup());

describe('POST /api/projects/<ID>/edit', () => {
  it('状態に依存するので、毎回応答を作る（ビルド時に固定しない）', () => {
    expect(dynamic).toBe('force-dynamic');
  });

  it('形の崩れた本文は 400 でサービスに渡さない', async () => {
    const { id } = await fx().service.create();
    const edit = vi.spyOn(fx().service, 'edit');
    for (const body of ['{', JSON.stringify({ target: 'x', baseVersion: 0, config: {} })]) {
      const response = await post(id, body);
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: '送信の形が正しくありません' });
    }
    expect(edit).not.toHaveBeenCalled();
  });

  it('本文をサービスに渡し、結果のステータスと文言を返す', async () => {
    const { id } = await fx().service.create();
    const edit = vi.spyOn(fx().service, 'edit');
    const response = await post(
      id,
      JSON.stringify({ target: 'lp', baseVersion: 0, config: { a: 1 } }),
    );
    expect(edit).toHaveBeenCalledWith(id, { target: 'lp', baseVersion: 0, config: { a: 1 } });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'まだ設定を書き出していません' });
  });

  it('成功したらプロジェクトを返す', async () => {
    const { id } = await fx().service.create();
    const project = { id, title: 'x' };
    vi.spyOn(fx().service, 'edit').mockResolvedValue({ ok: true, value: project as never });
    const response = await post(
      id,
      JSON.stringify({ target: 'scene', baseVersion: 1, config: {} }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ project });
  });
});
