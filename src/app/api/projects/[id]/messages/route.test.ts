// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeService, reply } from '../../../../../../test/projectServiceFixture';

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

describe('POST /api/projects/<ID>/messages', () => {
  it('状態に依存するので、毎回応答を作る（ビルド時に固定しない）', () => {
    expect(dynamic).toBe('force-dynamic');
  });

  it('会話を進めたプロジェクトを返す', async () => {
    const { id } = await fx().service.create();
    fx().createMessage.mockResolvedValueOnce(reply([{ type: 'text', text: 'ようこそ' }]));
    const response = await post(id, JSON.stringify({ kind: 'start' }));
    expect(response.status).toBe(200);
    const { project } = await response.json();
    expect(project.timeline).toEqual([{ kind: 'assistant', text: 'ようこそ' }]);
  });

  it('形の崩れた本文は 400', async () => {
    const { id } = await fx().service.create();
    for (const body of ['{', JSON.stringify({ kind: 'upload' })]) {
      const response = await post(id, body);
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: '送信の形が正しくありません' });
    }
    expect(fx().createMessage).not.toHaveBeenCalled();
  });

  it('サービスの失敗はステータスと文言で返す', async () => {
    const response = await post('00000000-0000-4000-8000-000000000000', '{"kind":"start"}');
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'プロジェクトが見つかりません' });
  });
});
