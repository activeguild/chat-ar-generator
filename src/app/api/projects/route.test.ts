// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeService } from '../../../../test/projectServiceFixture';

const h = vi.hoisted(() => ({ fixture: null as Awaited<ReturnType<typeof makeService>> | null }));
vi.mock('../../../lib/server/instance', () => ({ projectService: () => h.fixture?.service }));

const { GET, POST, dynamic } = await import('./route');

beforeEach(async () => {
  h.fixture = await makeService();
});
afterEach(() => h.fixture?.cleanup());

describe('/api/projects', () => {
  it('状態に依存するので、毎回応答を作る（ビルド時に固定しない）', () => {
    expect(dynamic).toBe('force-dynamic');
  });

  it('POST でプロジェクトを作り 201 で返す。GET で一覧に出る', async () => {
    const created = await POST();
    expect(created.status).toBe(201);
    expect(created.headers.get('content-type')).toContain('application/json');
    const { project } = await created.json();
    expect(project).toMatchObject({ title: null, timeline: [], pendingQuestion: null });
    expect(project).not.toHaveProperty('history');

    const list = await GET();
    expect(await list.json()).toEqual({
      projects: [
        {
          id: project.id,
          title: null,
          updatedAt: project.updatedAt,
          arType: null,
          published: false,
        },
      ],
    });
  });
});
