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
          thumbnail: null,
        },
      ],
    });
  });

  it('作りたいものを送ると、その文から始まる書き出し前のプロジェクトを作る', async () => {
    const created = await POST(post('{"idea":"夏祭りで金魚を集めるゲーム"}'));
    expect(created.status).toBe(201);
    const { project } = await created.json();
    expect(project).toMatchObject({
      title: null,
      publishedVersion: 0,
      config: null,
      timeline: [{ kind: 'user', text: '作りたいもの: 夏祭りで金魚を集めるゲーム' }],
      awaitingStart: true,
    });
    const { projects } = await (await GET()).json();
    expect(projects).toMatchObject([{ id: project.id, published: false }]);
  });

  it('例を選ぶと、その設定で書き出したプロジェクトを作る', async () => {
    const created = await POST(post('{"example":"starHunt"}'));
    expect(created.status).toBe(201);
    const { project } = await created.json();
    expect(project).toMatchObject({
      title: '夜空の星さがし',
      publishedVersion: 1,
      config: exampleConfig('starHunt'),
      timeline: [{ kind: 'user', text: '例「夜空の星さがし」から始めます' }],
      awaitingStart: true,
    });
    const { projects } = await (await GET()).json();
    expect(projects).toMatchObject([
      { id: project.id, arType: 'ar360', published: true, thumbnail: '/scenes/starry-sky.jpg' },
    ]);
  });

  it.each([
    ['festivalPoster', '花火の上がるポスター'],
    ['cakeMenu', 'ケーキが飛び出すメニュー'],
    ['seaCard', '魚が泳ぎ出すカード'],
  ])('画像トラッキングの例 %s も選べ、見本のかざす画像が一覧の絵になる', async (example, title) => {
    const created = await POST(post(JSON.stringify({ example })));
    expect(created.status).toBe(201);
    const { project } = await created.json();
    expect(project).toMatchObject({ title, publishedVersion: 1 });
    const { projects } = await (await GET()).json();
    expect(projects).toMatchObject([{ id: project.id, arType: 'imageTracking', published: true }]);
    expect(projects[0].thumbnail).toContain('image-1');
  });

  it('前に作った AR を元に、同じ設定で書き出した新しいプロジェクトを作る', async () => {
    const { project: source } = await (await POST(post('{"example":"starHunt"}'))).json();
    const created = await POST(post(JSON.stringify({ copyFrom: source.id })));
    expect(created.status).toBe(201);
    const { project } = await created.json();
    expect(project.id).not.toBe(source.id);
    expect(project).toMatchObject({
      title: '夜空の星さがし（コピー）',
      publishedVersion: 1,
      config: exampleConfig('starHunt'),
      timeline: [{ kind: 'user', text: '「夜空の星さがし」を元に、新しい AR を作ります' }],
      awaitingStart: true,
    });
    expect((await (await GET()).json()).projects).toHaveLength(2);
  });

  it('元のプロジェクトが無ければ 404 で、作らない', async () => {
    const response = await POST(post('{"copyFrom":"00000000-0000-4000-8000-000000000000"}'));
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'プロジェクトが見つかりません' });
    expect(await (await GET()).json()).toEqual({ projects: [] });
  });

  it.each([
    '{"example":"none"}',
    '{"example":"starHunt","title":"a"}',
    '{"copyFrom":1}',
    '{"idea":""}',
    '{"idea":" \\n"}',
    `{"idea":"${'あ'.repeat(301)}"}`,
    '{"idea":"夏祭り","example":"starHunt"}',
    '{}',
    '{',
  ])('形の違う本文（%s）は 400 で、プロジェクトを作らない', async (body) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = await POST(post(body));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: '送信の形が正しくありません' });
    expect(await (await GET()).json()).toEqual({ projects: [] });
  });
});
