// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeService } from '../../../../test/projectServiceFixture';
import { exampleConfig } from '../../../lib/ar360/examples';

const h = vi.hoisted(() => ({ fixture: null as Awaited<ReturnType<typeof makeService>> | null }));
vi.mock('../../../lib/server/instance', () => ({ projectService: () => h.fixture?.service }));

const { GET, POST, dynamic } = await import('./route');

const post = (body?: string) =>
  new Request('http://localhost:3000/api/projects', { method: 'POST', body });

beforeEach(async () => {
  h.fixture = await makeService();
});
afterEach(() => h.fixture?.cleanup());

describe('/api/projects', () => {
  it('状態に依存するので、毎回応答を作る（ビルド時に固定しない）', () => {
    expect(dynamic).toBe('force-dynamic');
  });

  it('POST でプロジェクトを作り 201 で返す。GET で一覧に出る', async () => {
    const created = await POST(post());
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

  it('例を選ぶと、その設定で書き出したプロジェクトを作る', async () => {
    const created = await POST(post('{"example":"starHunt"}'));
    expect(created.status).toBe(201);
    const { project } = await created.json();
    expect(project).toMatchObject({
      title: 'ふしぎな森の星さがし',
      publishedVersion: 1,
      config: exampleConfig('starHunt'),
      timeline: [{ kind: 'user', text: '例「ふしぎな森の星さがし」から始めます' }],
      awaitingStart: true,
    });
    const { projects } = await (await GET()).json();
    expect(projects).toMatchObject([{ id: project.id, arType: 'ar360', published: true }]);
  });

  it.each(['{"example":"none"}', '{"example":"starHunt","title":"a"}', '{}', '{'])(
    '形の違う本文（%s）は 400 で、プロジェクトを作らない',
    async (body) => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const response = await POST(post(body));
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: '送信の形が正しくありません' });
      expect(await (await GET()).json()).toEqual({ projects: [] });
    },
  );
});
