// @vitest-environment node
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createProjectStore, isProjectId, ProjectUnreadableError, toData } from './store';

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'store-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('isProjectId', () => {
  it('UUID だけを ID として受け付ける', () => {
    expect(isProjectId('0b9e6a4e-1f3c-4b8a-9d2e-5f6a7b8c9d0e')).toBe(true);
    expect(isProjectId('0B9E6A4E-1F3C-4B8A-9D2E-5F6A7B8C9D0E')).toBe(false);
    expect(isProjectId('../etc/passwd')).toBe(false);
    expect(isProjectId('0b9e6a4e-1f3c-4b8a-9d2e-5f6a7b8c9d0e/x')).toBe(false);
    expect(isProjectId('x0b9e6a4e-1f3c-4b8a-9d2e-5f6a7b8c9d0e')).toBe(false);
  });
});

describe('createProjectStore', () => {
  it('作ったプロジェクトを project.json に保存し、読み戻せる', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-04T01:00:00.000Z'));
    const store = createProjectStore(root);
    const created = await store.create('claude-code');
    expect(isProjectId(created.id)).toBe(true);
    expect(created).toEqual({
      id: created.id,
      createdAt: '2026-12-04T01:00:00.000Z',
      updatedAt: '2026-12-04T01:00:00.000Z',
      title: null,
      config: null,
      publishedVersion: 0,
      pendingQuestion: null,
      pendingToolUseId: null,
      pendingToolResults: [],
      history: [],
      timeline: [],
      needsRetry: false,
      uploads: [],
      backend: 'claude-code',
      sessionId: null,
      retryPrompt: null,
      sendStart: null,
      configNotice: false,
    });
    const file = JSON.parse(
      await readFile(join(root, 'data', 'projects', created.id, 'project.json'), 'utf8'),
    );
    expect(file).toEqual(created);
    expect(await store.get(created.id)).toEqual(created);
    vi.useRealTimers();
  });

  it('無いプロジェクト・不正な ID は null', async () => {
    const store = createProjectStore(root);
    expect(await store.get('0b9e6a4e-1f3c-4b8a-9d2e-5f6a7b8c9d0e')).toBeNull();
    expect(await store.get('../x')).toBeNull();
  });

  it('壊れた project.json は読み込めない例外にする（黙って作り直さない）', async () => {
    const store = createProjectStore(root);
    const p = await store.create('api');
    await writeFile(join(root, 'data', 'projects', p.id, 'project.json'), '{');
    const error = await store.get(p.id).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ProjectUnreadableError);
    expect(error).toMatchObject({ message: `project ${p.id} could not be read` });
    expect((error as Error).cause).toBeInstanceOf(SyntaxError);
  });

  it.each([
    ['配列', []],
    ['空のオブジェクト', {}],
    ['updatedAt が無い', 'updatedAt'],
    ['timeline の形が違う', 'timeline'],
    ['経路が知らない値', 'backend'],
    ['会話のブロックに type が無い', 'history'],
    ['送信の始まりが負', 'sendStart-negative'],
    ['送信の始まりが整数でない', 'sendStart-fraction'],
    ['答えた質問の ID が文字列でない', 'sendStart-answer'],
  ])('JSON としては読めるが形が違う（%s）ものも読み込めない', async (_label, broken) => {
    const store = createProjectStore(root);
    const p = await store.create('api');
    const record: Record<string, unknown> = { ...p };
    let value: unknown = broken;
    if (broken === 'updatedAt') delete record.updatedAt;
    if (broken === 'timeline') record.timeline = [{ kind: 'user' }];
    if (broken === 'backend') record.backend = 'other';
    if (broken === 'history') record.history = [{ role: 'user', content: [{ text: 'x' }] }];
    if (broken === 'sendStart-negative') record.sendStart = { from: -1, answerId: null };
    if (broken === 'sendStart-fraction') record.sendStart = { from: 1.5, answerId: null };
    if (broken === 'sendStart-answer') record.sendStart = { from: 0, answerId: 3 };
    if (typeof broken === 'string') value = record;
    await writeFile(join(root, 'data', 'projects', p.id, 'project.json'), JSON.stringify(value));
    const error = await store.get(p.id).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ProjectUnreadableError);
  });

  it('経路と会話の ID が無い古いプロジェクトは API の経路・会話の ID なしとして読む', async () => {
    const store = createProjectStore(root);
    const p = await store.create('claude-code');
    const { backend: _b, sessionId: _s, retryPrompt: _p, sendStart: _t, ...old } = p;
    await writeFile(join(root, 'data', 'projects', p.id, 'project.json'), JSON.stringify(old));
    expect(await store.get(p.id)).toEqual({
      ...p,
      backend: 'api',
      sessionId: null,
      retryPrompt: null,
      sendStart: null,
      configNotice: false,
    });
  });

  it('設定・質問・画像・会話の入ったプロジェクトも読み戻せる', async () => {
    const store = createProjectStore(root);
    const p = await store.create('api');
    const full = {
      ...p,
      title: '夜の森',
      config: {
        title: '夜の森',
        description: '',
        background: { type: 'image', file: 'pano.jpg' },
        objects: [{ shape: 'box', color: '#FFFFFF', label: '' }],
        features: { findGame: true, spatialAudio: false, fireworks: false, walking: false },
        layout: { type: 'scatter', distance: 5, seed: 3 },
        lp: {
          layout: 'left',
          background: { type: 'blurredPanorama' },
          textColor: '#FFFFFF',
          buttonColor: '#F2A541',
          buttonTextColor: '#14213D',
          heading: '夜の森',
          body: '',
          button: '始める',
          showHowTo: false,
        },
        ui: {
          compass: 'none',
          viewToggle: 'top',
          sound: 'none',
          recenter: 'none',
          counter: 'bottom',
          reticle: false,
        },
      },
      publishedVersion: 2,
      pendingQuestion: {
        id: 'q',
        text: '？',
        options: [{ label: '夜', value: 'night' }],
        multiple: false,
        allowText: true,
      },
      pendingToolUseId: 'q',
      pendingToolResults: [{ type: 'tool_result', tool_use_id: 'c', content: 'ok' }],
      history: [
        { role: 'user', content: 'こんにちは' },
        { role: 'assistant', content: [{ type: 'text', text: 'はい' }] },
      ],
      timeline: [
        { kind: 'user', text: 'a' },
        { kind: 'assistant', text: 'b' },
        {
          kind: 'question',
          question: { id: 'q', text: '？', options: [], multiple: true, allowText: true },
          answer: null,
        },
        { kind: 'notice', text: 'c' },
        { kind: 'error', text: 'd' },
      ],
      needsRetry: true,
      uploads: [
        { file: 'pano-1.jpg', width: 4096, height: 2048 },
        { file: 'pano-2.png', width: 8192, height: 4096 },
      ],
      sessionId: 'session-1',
      retryPrompt: '森',
      sendStart: { from: 1, answerId: 'toolu_q' },
    };
    await writeFile(join(root, 'data', 'projects', p.id, 'project.json'), JSON.stringify(full));
    expect(await store.get(p.id)).toEqual(full);
  });

  it('LP・UI・配置を選べるようにする前の設定は、今の形に読み替えて読む', async () => {
    const store = createProjectStore(root);
    const p = await store.create('api');
    const legacyConfig = {
      title: '夜の森',
      description: '',
      background: { type: 'image', file: 'pano.jpg' },
      objects: [{ shape: 'box', color: '#FFFFFF', label: '' }],
      radius: 4,
      features: { findGame: false, spatialAudio: false, fireworks: false, walking: false },
    };
    await writeFile(
      join(root, 'data', 'projects', p.id, 'project.json'),
      JSON.stringify({ ...p, config: legacyConfig }),
    );
    const loaded = await store.get(p.id);
    expect(loaded?.config?.layout).toEqual({ type: 'ring', distance: 4 });
    expect(loaded?.config?.lp.heading).toBe('夜の森');
    expect(loaded?.config && 'radius' in loaded.config).toBe(false);
    // 読み替えたことを次の送信で Claude に伝える
    expect(loaded?.configNotice).toBe(true);
    if (loaded) await store.save(loaded);
    expect((await store.get(p.id))?.configNotice).toBe(true);
    if (loaded) await store.save({ ...loaded, configNotice: false });
    expect((await store.get(p.id))?.configNotice).toBe(false);
  });

  it.each([
    ['pano.jpg', [{ file: 'pano.jpg', width: 4096, height: 2048 }]],
    ['pano.png', [{ file: 'pano.png', width: 8192, height: 4096 }]],
  ])(
    '別名で保存する前のプロジェクトの画像（%s）は、アップロードの 1 枚目として読む',
    async (_file, uploads) => {
      const store = createProjectStore(root);
      const p = await store.create('api');
      const { uploads: _u, ...old } = p;
      const legacy = { ...old, pano: uploads[0] };
      await writeFile(join(root, 'data', 'projects', p.id, 'project.json'), JSON.stringify(legacy));
      expect((await store.get(p.id))?.uploads).toEqual(uploads);
      const none = { ...old, pano: null };
      await writeFile(join(root, 'data', 'projects', p.id, 'project.json'), JSON.stringify(none));
      expect((await store.get(p.id))?.uploads).toEqual([]);
    },
  );

  it.each(['../x.jpg', 'pano.gif', 'pano-0.jpg', 'a/pano-1.jpg'])(
    'アップロードの名前が %s のものは読み込めない',
    async (file) => {
      const store = createProjectStore(root);
      const p = await store.create('api');
      const broken = { ...p, uploads: [{ file, width: 2, height: 1 }] };
      await writeFile(join(root, 'data', 'projects', p.id, 'project.json'), JSON.stringify(broken));
      await expect(store.get(p.id)).rejects.toBeInstanceOf(ProjectUnreadableError);
    },
  );

  it('保存すると updatedAt を更新する', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-04T01:00:00.000Z'));
    const store = createProjectStore(root);
    const p = await store.create('api');
    vi.setSystemTime(new Date('2026-12-04T02:00:00.000Z'));
    const saved = await store.save({ ...p, title: '森' });
    expect(saved.updatedAt).toBe('2026-12-04T02:00:00.000Z');
    expect(await store.get(p.id)).toEqual({ ...p, title: '森', updatedAt: saved.updatedAt });
    vi.useRealTimers();
  });

  it('一覧は更新日時の新しい順', async () => {
    vi.useFakeTimers();
    const store = createProjectStore(root);
    vi.setSystemTime(new Date('2026-12-04T01:00:00.000Z'));
    const a = await store.create('api');
    vi.setSystemTime(new Date('2026-12-04T02:00:00.000Z'));
    const b = await store.create('api');
    vi.setSystemTime(new Date('2026-12-04T03:00:00.000Z'));
    await store.save({ ...a, title: 'A' });
    vi.useRealTimers();
    expect(await store.list()).toEqual([
      { id: a.id, title: 'A', updatedAt: '2026-12-04T03:00:00.000Z' },
      { id: b.id, title: null, updatedAt: '2026-12-04T02:00:00.000Z' },
    ]);
  });

  it('一覧の並びはフォルダの順ではなく更新日時で決める', async () => {
    const { mkdir } = await import('node:fs/promises');
    const store = createProjectStore(root);
    const base = await store.create('api');
    const older = '00000000-0000-4000-8000-000000000000';
    const newer = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
    for (const [id, updatedAt] of [
      [older, '2026-12-01T00:00:00.000Z'],
      [newer, '2026-12-09T00:00:00.000Z'],
    ] as const) {
      await mkdir(join(root, 'data', 'projects', id));
      await writeFile(
        join(root, 'data', 'projects', id, 'project.json'),
        JSON.stringify({ ...base, id, updatedAt }),
      );
    }
    const ids = (await store.list()).map((p) => p.id);
    expect(ids[0]).toBe(newer);
    expect(ids.at(-1)).toBe(older);
  });

  it('ID でない値ではフォルダの外を読まない', async () => {
    const store = createProjectStore(root);
    const p = await store.create('api');
    expect(await store.get(`../projects/${p.id}`)).toBeNull();
  });

  it('プロジェクトが 1 件も無ければ一覧は空', async () => {
    expect(await createProjectStore(root).list()).toEqual([]);
  });

  it('壊れた project.json は一覧から外してログに出し、他は返す', async () => {
    const { writeFile } = await import('node:fs/promises');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const store = createProjectStore(root);
    const good = await store.create('api');
    const broken = await store.create('api');
    await writeFile(join(root, 'data', 'projects', broken.id, 'project.json'), '{');
    expect((await store.list()).map((p) => p.id)).toEqual([good.id]);
    expect(log).toHaveBeenCalledWith(expect.any(ProjectUnreadableError));
    const shaped = await store.create('api');
    await writeFile(join(root, 'data', 'projects', shaped.id, 'project.json'), '[]');
    expect((await store.list()).map((p) => p.id)).toEqual([good.id]);
  });

  it('一覧のフォルダを読めないとき（無い以外）は投げる', async () => {
    const { mkdir, writeFile } = await import('node:fs/promises');
    await mkdir(join(root, 'data'), { recursive: true });
    await writeFile(join(root, 'data', 'projects'), 'not a folder');
    await expect(createProjectStore(root).list()).rejects.toThrow(/ENOTDIR/);
  });

  it('ID でないフォルダは一覧に入れない', async () => {
    const store = createProjectStore(root);
    await store.create('api');
    const { mkdir } = await import('node:fs/promises');
    await mkdir(join(root, 'data', 'projects', 'tmp'), { recursive: true });
    expect(await store.list()).toHaveLength(1);
  });

  it('アセットはプロジェクトのフォルダに書き、パスを返す', async () => {
    const store = createProjectStore(root);
    const p = await store.create('api');
    const path = await store.writeAsset(p.id, 'pano.jpg', Buffer.from('abc'));
    expect(path).toBe(join(root, 'data', 'projects', p.id, 'assets', 'pano.jpg'));
    expect(await readFile(path, 'utf8')).toBe('abc');
    expect(store.assetPath(p.id, 'pano.jpg')).toBe(path);
    // 2 回目（assets がもうある）も書ける
    await store.writeAsset(p.id, 'pano.jpg', Buffer.from('def'));
    expect(await readFile(path, 'utf8')).toBe('def');
  });

  it('生成ページのフォルダは output/<ID>', () => {
    const store = createProjectStore(root);
    expect(store.outputDir('0b9e6a4e-1f3c-4b8a-9d2e-5f6a7b8c9d0e')).toBe(
      join(root, 'output', '0b9e6a4e-1f3c-4b8a-9d2e-5f6a7b8c9d0e'),
    );
  });
});

describe('toData', () => {
  it('Claude に送る会話の生データを外す', async () => {
    const store = createProjectStore(root);
    const p = await store.create('api');
    const view = toData({
      ...p,
      history: [{ role: 'user', content: 'x' }],
      sendStart: { from: 0, answerId: null },
    });
    expect(view).not.toHaveProperty('history');
    expect(view).not.toHaveProperty('pendingToolResults');
    expect(view).not.toHaveProperty('pendingToolUseId');
    expect(view).not.toHaveProperty('sessionId');
    expect(view).not.toHaveProperty('retryPrompt');
    expect(view).not.toHaveProperty('sendStart');
    expect(view).toEqual({
      id: p.id,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      title: null,
      config: null,
      publishedVersion: 0,
      pendingQuestion: null,
      timeline: [],
      needsRetry: false,
      uploads: [],
      backend: 'api',
    });
  });
});
