// @vitest-environment node
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createProjectStore, isProjectId, toView } from './store';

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
    const created = await store.create();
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
      pano: null,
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

  it('壊れた project.json は例外にする（黙って作り直さない）', async () => {
    const store = createProjectStore(root);
    const p = await store.create();
    await writeFile(join(root, 'data', 'projects', p.id, 'project.json'), '{');
    await expect(store.get(p.id)).rejects.toThrow(SyntaxError);
  });

  it('保存すると updatedAt を更新する', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-04T01:00:00.000Z'));
    const store = createProjectStore(root);
    const p = await store.create();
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
    const a = await store.create();
    vi.setSystemTime(new Date('2026-12-04T02:00:00.000Z'));
    const b = await store.create();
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
    const base = await store.create();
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
    const p = await store.create();
    expect(await store.get(`../projects/${p.id}`)).toBeNull();
  });

  it('プロジェクトが 1 件も無ければ一覧は空', async () => {
    expect(await createProjectStore(root).list()).toEqual([]);
  });

  it('壊れた project.json は一覧から外してログに出し、他は返す', async () => {
    const { writeFile } = await import('node:fs/promises');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const store = createProjectStore(root);
    const good = await store.create();
    const broken = await store.create();
    await writeFile(join(root, 'data', 'projects', broken.id, 'project.json'), '{');
    expect((await store.list()).map((p) => p.id)).toEqual([good.id]);
    expect(log).toHaveBeenCalledWith(
      `project ${broken.id} could not be read`,
      expect.any(SyntaxError),
    );
  });

  it('一覧のフォルダを読めないとき（無い以外）は投げる', async () => {
    const { mkdir, writeFile } = await import('node:fs/promises');
    await mkdir(join(root, 'data'), { recursive: true });
    await writeFile(join(root, 'data', 'projects'), 'not a folder');
    await expect(createProjectStore(root).list()).rejects.toThrow(/ENOTDIR/);
  });

  it('ID でないフォルダは一覧に入れない', async () => {
    const store = createProjectStore(root);
    await store.create();
    const { mkdir } = await import('node:fs/promises');
    await mkdir(join(root, 'data', 'projects', 'tmp'), { recursive: true });
    expect(await store.list()).toHaveLength(1);
  });

  it('アセットはプロジェクトのフォルダに書き、パスを返す', async () => {
    const store = createProjectStore(root);
    const p = await store.create();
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

describe('toView', () => {
  it('Claude に送る会話の生データを外す', async () => {
    const store = createProjectStore(root);
    const p = await store.create();
    const view = toView({ ...p, history: [{ role: 'user', content: 'x' }] });
    expect(view).not.toHaveProperty('history');
    expect(view).not.toHaveProperty('pendingToolResults');
    expect(view).not.toHaveProperty('pendingToolUseId');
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
      pano: null,
    });
  });
});
