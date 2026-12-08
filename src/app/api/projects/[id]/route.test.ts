// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeService } from '../../../../../test/projectServiceFixture';

const h = vi.hoisted(() => ({ fixture: null as Awaited<ReturnType<typeof makeService>> | null }));
const fx = () => h.fixture as NonNullable<typeof h.fixture>;
vi.mock('../../../../lib/server/instance', () => ({ projectService: () => h.fixture?.service }));

const { GET, dynamic } = await import('./route');
const call = (id: string) => GET(new Request('http://x'), { params: Promise.resolve({ id }) });

beforeEach(async () => {
  h.fixture = await makeService();
});
afterEach(() => h.fixture?.cleanup());

describe('GET /api/projects/<ID>', () => {
  it('状態に依存するので、毎回応答を作る（ビルド時に固定しない）', () => {
    expect(dynamic).toBe('force-dynamic');
  });

  it('プロジェクトを返す', async () => {
    const created = await fx().service.create();
    const response = await call(created.id);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ project: created });
  });

  it('無ければ 404 と文言', async () => {
    const response = await call('00000000-0000-4000-8000-000000000000');
    expect(response.status).toBe(404);
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(await response.json()).toEqual({ error: 'プロジェクトが見つかりません' });
  });
});
