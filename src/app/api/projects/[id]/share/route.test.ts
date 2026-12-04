// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeService } from '../../../../../../test/projectServiceFixture';

const h = vi.hoisted(() => ({ fixture: null as Awaited<ReturnType<typeof makeService>> | null }));
const fx = () => h.fixture as NonNullable<typeof h.fixture>;
vi.mock('../../../../../lib/server/instance', () => ({ projectService: () => h.fixture?.service }));
vi.mock('../../../../../lib/server/share', () => ({
  shareInfo: async (id: string) => ({
    url: `lan|${id}`,
    qr: 'data:',
    secure: false,
  }),
}));

const { GET, dynamic } = await import('./route');
const get = (id: string) =>
  GET(new Request('http://localhost:3000/api/projects/x/share'), {
    params: Promise.resolve({ id }),
  });

beforeEach(async () => {
  h.fixture = await makeService();
});
afterEach(() => h.fixture?.cleanup());

describe('GET /api/projects/<ID>/share', () => {
  it('状態に依存するので、毎回応答を作る（ビルド時に固定しない）', () => {
    expect(dynamic).toBe('force-dynamic');
  });

  it('プロジェクトの共有先を返す', async () => {
    const { id } = await fx().service.create();
    const response = await get(id);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      share: { url: `lan|${id}`, qr: 'data:', secure: false },
    });
  });

  it('無いプロジェクトは 404', async () => {
    const response = await get('00000000-0000-4000-8000-000000000000');
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'プロジェクトが見つかりません' });
  });
});
