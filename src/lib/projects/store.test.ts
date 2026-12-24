// @vitest-environment node
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { itConfig } from '../../../test/imageTrackingConfig';
import { exampleConfig } from '../ar360/examples';
import {
  createProjectStore,
  isProjectId,
  type ProjectRecord,
  ProjectUnreadableError,
  toData,
} from './store';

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
      media: [],
      backend: 'claude-code',
      usage: {
        inputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        cacheWrite1hTokens: 0,
        outputTokens: 0,
      },
      sessionId: null,
      retryPrompt: null,
      sendStart: null,
      typedTexts: [],
      versions: [],
    });
    const file = JSON.parse(
      await readFile(join(root, 'data', 'projects', created.id, 'project.json'), 'utf8'),
    );
    expect(file).toEqual(created);
    expect(await store.get(created.id)).toEqual(created);
    vi.useRealTimers();
  });

  it('素材をまとめて別のプロジェクトに写す。素材が無ければ何もしない', async () => {
    const store = createProjectStore(root);
    const from = await store.create('api');
    const to = await store.create('api');
    await store.copyAssets(from.id, to.id);
    await expect(readFile(store.assetPath(to.id, 'image-1.png'))).rejects.toThrow('ENOENT');
    await store.writeAsset(from.id, 'image-1.png', Buffer.from('a'));
    await store.writeAsset(from.id, 'image-1-target.png', Buffer.from('b'));
    await store.copyAssets(from.id, to.id);
    expect(await readFile(store.assetPath(to.id, 'image-1.png'), 'utf8')).toBe('a');
    expect(await readFile(store.assetPath(to.id, 'image-1-target.png'), 'utf8')).toBe('b');
  });

  it('素材を写せない失敗は、そのまま投げる', async () => {
    const store = createProjectStore(root);
    const from = await store.create('api');
    const to = await store.create('api');
    await store.writeAsset(from.id, 'image-1.png', Buffer.from('a'));
    await writeFile(join(root, 'data', 'projects', to.id, 'assets'), '');
    await expect(store.copyAssets(from.id, to.id)).rejects.toThrow();
  });

  it('中身を作れなかったら、途中で置いたファイルも残さずに投げる', async () => {
    const store = createProjectStore(root);
    const failed = store.create('api', async (empty) => {
      await store.writeAsset(empty.id, 'image-1.png', Buffer.from('a'));
      throw new Error('書けません');
    });
    await expect(failed).rejects.toThrow('書けません');
    expect(await readdir(join(root, 'data', 'projects'))).toEqual([]);
  });

  it('保存に失敗したときも、素材と書き出したページを残さずに投げる', async () => {
    const store = createProjectStore(root);
    const failed = store.create('api', async (empty) => {
      await store.writeAsset(empty.id, 'image-1.png', Buffer.from('a'));
      await mkdir(store.outputDir(empty.id), { recursive: true });
      await mkdir(`${store.outputDir(empty.id)}.tmp`);
      // 同じ名前のフォルダがあると project.json を書けない
      await mkdir(join(root, 'data', 'projects', empty.id, 'project.json.tmp'));
      return empty;
    });
    await expect(failed).rejects.toThrow('EISDIR');
    expect(await readdir(join(root, 'data', 'projects'))).toEqual([]);
    expect(await readdir(join(root, 'output'))).toEqual([]);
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
    ['使用量が負', 'usage-negative'],
    ['使用量が整数でない', 'usage-fraction'],
    ['使用量の区分が足りない', 'usage-missing'],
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
    if (broken === 'usage-negative') record.usage = { ...p.usage, outputTokens: -1 };
    if (broken === 'usage-fraction') record.usage = { ...p.usage, inputTokens: 1.5 };
    if (broken === 'usage-missing') {
      const { cacheWrite1hTokens: _c, ...rest } = p.usage;
      record.usage = rest;
    }
    if (typeof broken === 'string') value = record;
    await writeFile(join(root, 'data', 'projects', p.id, 'project.json'), JSON.stringify(value));
    const error = await store.get(p.id).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ProjectUnreadableError);
  });

  it.each(['backend', 'sessionId', 'retryPrompt', 'sendStart', 'uploads'])(
    '%s が無いプロジェクトは読み込めない',
    async (field) => {
      const store = createProjectStore(root);
      const p = await store.create('claude-code');
      const { [field as keyof typeof p]: _drop, ...missing } = p;
      await writeFile(
        join(root, 'data', 'projects', p.id, 'project.json'),
        JSON.stringify(missing),
      );
      expect(await store.get(p.id).catch((e: unknown) => e)).toBeInstanceOf(ProjectUnreadableError);
    },
  );

  it('LP・UI・配置の無い設定（radius を持つ形）や、文字列の発言を持つプロジェクトは読み込めない', async () => {
    const store = createProjectStore(root);
    const p = await store.create('api');
    const oldConfig = {
      title: '夜の森',
      description: '',
      background: { type: 'image', file: 'pano-1.jpg' },
      objects: [{ shape: 'box', color: '#FFFFFF', label: '' }],
      radius: 4,
      features: { findGame: false, spatialAudio: false, fireworks: false, walking: false },
    };
    const file = join(root, 'data', 'projects', p.id, 'project.json');
    await writeFile(file, JSON.stringify({ ...p, config: oldConfig }));
    expect(await store.get(p.id).catch((e: unknown) => e)).toBeInstanceOf(ProjectUnreadableError);
    await writeFile(
      file,
      JSON.stringify({ ...p, history: [{ role: 'user', content: 'こんにちは' }] }),
    );
    expect(await store.get(p.id).catch((e: unknown) => e)).toBeInstanceOf(ProjectUnreadableError);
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
        background: { type: 'image', file: 'image-1.jpg' },
        objects: [{ shape: 'box', color: '#FFFFFF', label: '' }],
        features: { findGame: true, spatialAudio: false, fireworks: false, walking: false },
        layout: { type: 'scatter', distance: 5, seed: 3 },
        lp: {
          align: 'left',
          verticalPosition: 'bottom',
          background: { type: 'image', file: 'image-2.png', dim: 0.4 },
          textColor: '#FFFFFF',
          buttonColor: '#F2A541',
          buttonTextColor: '#14213D',
          font: 'mincho',
          buttonRadius: 'pill',
          blocks: [
            { type: 'logo', file: 'image-2.png', alt: 'ロゴ' },
            { type: 'heading', text: '夜の森', size: 'large' },
            { type: 'button', text: '始める' },
          ],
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
        options: [
          { label: '夜', value: 'night' },
          { label: '紺と金', value: 'navy', colors: ['#14213D', '#FCA311'] },
        ],
        multiple: false,
        allowText: true,
        image: false,
      },
      pendingToolUseId: 'q',
      pendingToolResults: [{ type: 'tool_result', tool_use_id: 'c', content: 'ok' }],
      history: [
        { role: 'user', content: [{ type: 'text', text: 'こんにちは' }] },
        { role: 'assistant', content: [{ type: 'text', text: 'はい' }] },
      ],
      timeline: [
        { kind: 'user', text: 'a' },
        { kind: 'assistant', text: 'b' },
        {
          kind: 'question',
          question: {
            id: 'q',
            text: '？',
            options: [{ label: '画像を使わない', value: 'skip' }],
            multiple: false,
            allowText: false,
            image: true,
            purpose: 'background',
          },
          answer: null,
          published: true,
          changes: ['背景'],
        },
        { kind: 'assistant', text: 'e', published: true, changes: [] },
        { kind: 'notice', text: 'c' },
        { kind: 'error', text: 'd' },
      ],
      needsRetry: true,
      uploads: [
        { file: 'image-1.jpg', width: 4096, height: 2048, bytes: 3_000_000 },
        { file: 'image-2.png', width: 512, height: 512, bytes: 40_000 },
      ],
      usage: {
        inputTokens: 1,
        cacheReadTokens: 2,
        cacheWriteTokens: 3,
        cacheWrite1hTokens: 1,
        outputTokens: 5,
      },
      sessionId: 'session-1',
      retryPrompt: '森',
      sendStart: { from: 1, answerId: 'toolu_q' },
      versions: [{ version: 2, savedAt: p.createdAt, label: '森', config: itConfig }],
    };
    await writeFile(join(root, 'data', 'projects', p.id, 'project.json'), JSON.stringify(full));
    expect(await store.get(p.id)).toEqual(full);
  });

  it('まとめた質問（質問ごとの見出し・選択肢）を、出ている質問と会話の両方で読み戻せる', async () => {
    const store = createProjectStore(root);
    const p = await store.create('api');
    const bundle = {
      id: 'q',
      text: 'まず土台を教えてください',
      options: [],
      multiple: false,
      allowText: false,
      image: false,
      parts: [
        {
          label: '用途',
          text: '用途は？',
          options: [{ label: 'イベント', value: 'event' }],
          multiple: false,
          allowText: true,
        },
        { label: '機能', text: '機能は？', options: [], multiple: true, allowText: true },
      ],
    };
    const saved = {
      ...p,
      pendingQuestion: bundle,
      pendingToolUseId: 'q',
      timeline: [{ kind: 'question', question: bundle, answer: null }],
    };
    await writeFile(join(root, 'data', 'projects', p.id, 'project.json'), JSON.stringify(saved));
    expect(await store.get(p.id)).toEqual(saved);
    const [first, second] = bundle.parts;
    const brokenParts = [
      [{ label: '用途' }],
      [],
      [first],
      [first, second, first, second, first].map((q, i) => ({ ...q, label: `${i}` })),
      [{ ...first, label: '' }, second],
      [{ ...first, label: 'あ'.repeat(21) }, second],
      [first, { ...second, label: '用途' }],
      [{ ...first, label: ' ' }, second],
      [{ ...first, label: '用途\n雰囲気' }, second],
      [{ ...first, label: '用途:' }, second],
    ];
    for (const parts of brokenParts) {
      for (const broken of [
        { ...saved, pendingQuestion: { ...bundle, parts } },
        {
          ...saved,
          timeline: [{ kind: 'question', question: { ...bundle, parts }, answer: null }],
        },
      ]) {
        await writeFile(
          join(root, 'data', 'projects', p.id, 'project.json'),
          JSON.stringify(broken),
        );
        await expect(store.get(p.id)).rejects.toBeInstanceOf(ProjectUnreadableError);
      }
    }
    const four = [first, second, first, second].map((q, i) => ({ ...q, label: `${i}` }));
    const ok = { ...saved, pendingQuestion: { ...bundle, parts: four } };
    await writeFile(join(root, 'data', 'projects', p.id, 'project.json'), JSON.stringify(ok));
    expect(await store.get(p.id)).toEqual(ok);
  });

  it.each(['../x.jpg', 'image.jpg', 'image.gif', 'image-0.jpg', 'a/image-1.jpg', 'pano-1.jpg'])(
    'アップロードの名前が %s のものは読み込めない',
    async (file) => {
      const store = createProjectStore(root);
      const p = await store.create('api');
      const broken = { ...p, uploads: [{ file, width: 2, height: 1, bytes: 1 }] };
      await writeFile(join(root, 'data', 'projects', p.id, 'project.json'), JSON.stringify(broken));
      await expect(store.get(p.id)).rejects.toBeInstanceOf(ProjectUnreadableError);
    },
  );

  it('前の形（大きさの無い画像・画像のカードの印の無い質問・固定の LP）のプロジェクトは読み込めない', async () => {
    const store = createProjectStore(root);
    const p = await store.create('api');
    const file = join(root, 'data', 'projects', p.id, 'project.json');
    const olds = [
      { ...p, uploads: [{ file: 'image-1.jpg', width: 2, height: 1 }] },
      {
        ...p,
        pendingQuestion: { id: 'q', text: '？', options: [], multiple: false, allowText: true },
      },
      // 画像のカードの用途が想定外の値なら、ほかの壊れた値と同じく読み込まない
      {
        ...p,
        pendingQuestion: {
          id: 'q',
          text: '？',
          options: [{ label: '画像を使わない', value: 'skip' }],
          multiple: false,
          allowText: false,
          image: true,
          purpose: 'logo',
        },
      },
    ];
    for (const old of olds) {
      await writeFile(file, JSON.stringify(old));
      await expect(store.get(p.id)).rejects.toBeInstanceOf(ProjectUnreadableError);
    }
  });

  it('使用量の無い（この機能より前に作った）プロジェクトは、使用量 0 として読み込む', async () => {
    const store = createProjectStore(root);
    const p = await store.create('claude-code');
    // ユーザーが打った文の記録も無い形で書く（画像トラッキングより前に作ったプロジェクト）
    const { usage: _u, typedTexts: _t, ...old } = p;
    await writeFile(join(root, 'data', 'projects', p.id, 'project.json'), JSON.stringify(old));
    expect(await store.get(p.id)).toEqual(p);
  });

  it('書き出した設定を、保存のたびに版として残す（同じ版は増やさない）', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-23T01:00:00.000Z'));
    const store = createProjectStore(root);
    const config = exampleConfig('starHunt');
    const created = await store.create('api', async (empty) => ({
      ...empty,
      config,
      publishedVersion: 1,
      timeline: [{ kind: 'user', text: '夜の森' }],
    }));
    const startsOnScene = true;
    const first = {
      version: 1,
      savedAt: '2026-12-23T01:00:00.000Z',
      label: '夜の森',
      config,
      startsOnScene,
    };
    expect(created.versions).toEqual([first]);
    vi.setSystemTime(new Date('2026-12-23T02:00:00.000Z'));
    const talked = await store.save({
      ...created,
      timeline: [...created.timeline, { kind: 'user', text: 'ありがとう' }],
    });
    expect(talked.versions).toEqual([first]);
    const edited = { ...config, title: '星の店' };
    const saved = await store.save({ ...talked, config: edited, publishedVersion: 2 });
    const second = {
      version: 2,
      savedAt: '2026-12-23T02:00:00.000Z',
      label: 'ありがとう',
      config: edited,
      startsOnScene,
    };
    expect(saved.versions).toEqual([first, second]);
    expect((await store.get(created.id))?.versions).toEqual([first, second]);
    vi.useRealTimers();
  });

  it('色で描く背景で作ったプロジェクトは、いまの設定も前の版も、近い景色に置き換えて読み込む（scene-background.md の R5）', async () => {
    const store = createProjectStore(root);
    const config = exampleConfig('starHunt');
    const p = await store.create('api', async (empty) => ({
      ...empty,
      config,
      publishedVersion: 1,
    }));
    const painted = (middle: string) => ({
      ...config,
      background: { type: 'procedural', sky: { middle }, ground: '#8CBF6E' },
    });
    const version = (n: number, saved: unknown) => ({
      ...p.versions[0],
      version: n,
      config: saved,
    });
    const old = {
      ...p,
      config: painted('#1B2A4A'),
      publishedVersion: 2,
      versions: [version(1, painted('#6DB5F0')), version(2, painted('#1B2A4A'))],
    };
    await writeFile(join(root, 'data', 'projects', p.id, 'project.json'), JSON.stringify(old));
    const read = await store.get(p.id);
    const scene = (id: string) => ({ ...config, background: { type: 'scene', scene: id } });
    expect(read?.config).toEqual(scene('starry-sky'));
    expect(read?.versions.map((v) => v.config)).toEqual([scene('meadow-day'), scene('starry-sky')]);
    expect(read?.versions.map((v) => v.sceneReplaced)).toEqual([true, true]);
    // 置き換えたことは、保存し直しても残る（次の書き出しで伝えるため）
    await store.save(read as ProjectRecord);
    expect((await store.get(p.id))?.versions).toEqual(read?.versions);
  });

  it('版の記録の無いプロジェクトでも、いまの版に背景を置き換えたことを残す', async () => {
    const store = createProjectStore(root);
    const config = exampleConfig('starHunt');
    const p = await store.create('api', async (empty) => ({
      ...empty,
      config,
      publishedVersion: 1,
    }));
    const { versions: _v, ...old } = {
      ...p,
      config: { ...config, background: { type: 'procedural', water: { type: 'sea' } } },
    };
    await writeFile(join(root, 'data', 'projects', p.id, 'project.json'), JSON.stringify(old));
    expect((await store.get(p.id))?.versions).toEqual([
      expect.objectContaining({
        version: 1,
        config: { ...config, background: { type: 'scene', scene: 'beach-day' } },
        sceneReplaced: true,
      }),
    ]);
  });

  it('版の記録の無い（この機能より前に作った）プロジェクトは、いまの版だけがあるものとして読み込む', async () => {
    const store = createProjectStore(root);
    const config = exampleConfig('starHunt');
    const p = await store.create('api', async (empty) => ({
      ...empty,
      config,
      publishedVersion: 5,
      timeline: [{ kind: 'user', text: 'ありがとう' }],
    }));
    const { versions: _v, ...old } = p;
    await writeFile(join(root, 'data', 'projects', p.id, 'project.json'), JSON.stringify(old));
    // 最後の発言が書き出しのきっかけとは限らないので、タイトルを出す
    expect((await store.get(p.id))?.versions).toEqual([
      { version: 5, savedAt: p.updatedAt, label: '夜空の星さがし', config },
    ]);
    const read = (await store.get(p.id)) as ProjectRecord;
    const next = await store.save({ ...read, publishedVersion: 6 });
    expect(next.versions.map((v) => [v.version, v.label])).toEqual([
      [5, '夜空の星さがし'],
      [6, 'ありがとう'],
    ]);
  });

  it('前の版の設定が古い形でも、プロジェクトは開ける', async () => {
    const store = createProjectStore(root);
    const p = await store.create('api');
    const old = { version: 1, savedAt: p.updatedAt, label: 'a', config: { radius: 5 } };
    await writeFile(
      join(root, 'data', 'projects', p.id, 'project.json'),
      JSON.stringify({ ...p, versions: [old] }),
    );
    expect((await store.get(p.id))?.versions).toEqual([old]);
  });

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
      {
        id: a.id,
        title: 'A',
        updatedAt: '2026-12-04T03:00:00.000Z',
        arType: null,
        published: false,
        thumbnail: null,
      },
      {
        id: b.id,
        title: null,
        updatedAt: '2026-12-04T02:00:00.000Z',
        arType: null,
        published: false,
        thumbnail: null,
      },
    ]);
  });

  it('一覧は保存した設定と書き出しの版から、種類と書き出しの状態を返す', async () => {
    const store = createProjectStore(root);
    const p = await store.create('api');
    const saved = await store.save({
      ...p,
      title: '夜の森',
      config: {
        title: '夜の森',
        description: '',
        background: { type: 'image', file: 'image-1.jpg' },
        objects: [{ shape: 'box', color: '#FFFFFF', label: '' }],
        features: { findGame: false, spatialAudio: false, fireworks: false, walking: false },
        layout: { type: 'scatter', distance: 5, seed: 3 },
        lp: {
          align: 'left',
          verticalPosition: 'bottom',
          background: { type: 'solid', color: '#000000' },
          textColor: '#FFFFFF',
          buttonColor: '#F2A541',
          buttonTextColor: '#14213D',
          font: 'gothic',
          buttonRadius: 'pill',
          blocks: [{ type: 'button', text: '始める' }],
        },
        ui: {
          compass: 'none',
          viewToggle: 'top',
          sound: 'none',
          recenter: 'none',
          counter: 'none',
          reticle: false,
        },
      },
      publishedVersion: 2,
    });
    expect(await store.list()).toEqual([
      {
        id: p.id,
        title: '夜の森',
        updatedAt: saved.updatedAt,
        arType: 'ar360',
        published: true,
        thumbnail: `/ar/${p.id}/image-1.jpg`,
      },
    ]);
  });

  it('画像トラッキングの設定を持つ前の形（media・typedTexts・usage の無い）プロジェクトも、種類と状態つきで一覧に出る', async () => {
    const store = createProjectStore(root);
    const p = await store.create('api');
    const { media: _m, typedTexts: _t, usage: _u, ...old } = p;
    await writeFile(
      join(root, 'data', 'projects', p.id, 'project.json'),
      JSON.stringify({ ...old, title: 'ポスター', config: itConfig, publishedVersion: 3 }),
    );
    expect(await store.list()).toEqual([
      {
        id: p.id,
        title: 'ポスター',
        updatedAt: p.updatedAt,
        arType: 'imageTracking',
        published: true,
        thumbnail: `/ar/${p.id}/${itConfig.target.file}`,
      },
    ]);
  });

  it('色で描く背景のままのプロジェクトは、置き換え先の近い景色を見本にする', async () => {
    const store = createProjectStore(root);
    const p = await store.create('api');
    const config = {
      ...exampleConfig('starHunt'),
      background: { type: 'procedural', water: { type: 'sea' } },
    };
    await writeFile(
      join(root, 'data', 'projects', p.id, 'project.json'),
      JSON.stringify({ ...p, config, publishedVersion: 1 }),
    );
    expect(await store.list()).toMatchObject([{ id: p.id, thumbnail: '/scenes/beach-day.jpg' }]);
  });

  it('一覧の並びはフォルダの順ではなく更新日時で決める', async () => {
    const { mkdir } = await import('node:fs/promises');
    const store = createProjectStore(root);
    const base = await store.create('api');
    const older = '00000000-0000-4000-8000-000000000000';
    const newer = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
    // 作ったプロジェクトの更新日時（いまの時刻）も固定する。固定しないと、日付が進んだ日に newer より新しくなる
    for (const [id, updatedAt] of [
      [older, '2026-12-01T00:00:00.000Z'],
      [base.id, '2026-12-05T00:00:00.000Z'],
      [newer, '2026-12-09T00:00:00.000Z'],
    ] as const) {
      await mkdir(join(root, 'data', 'projects', id), { recursive: true });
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
    const path = await store.writeAsset(p.id, 'image-1.jpg', Buffer.from('abc'));
    expect(path).toBe(join(root, 'data', 'projects', p.id, 'assets', 'image-1.jpg'));
    expect(await readFile(path, 'utf8')).toBe('abc');
    expect(store.assetPath(p.id, 'image-1.jpg')).toBe(path);
    // 2 回目（assets がもうある）も書ける
    await store.writeAsset(p.id, 'image-1.jpg', Buffer.from('def'));
    expect(await readFile(path, 'utf8')).toBe('def');
  });

  it('生成ページのフォルダは output/<ID>', () => {
    const store = createProjectStore(root);
    expect(store.outputDir('0b9e6a4e-1f3c-4b8a-9d2e-5f6a7b8c9d0e')).toBe(
      join(root, 'output', '0b9e6a4e-1f3c-4b8a-9d2e-5f6a7b8c9d0e'),
    );
  });
});

describe('残りを任された印（chat-leave-rest.md の R5）', () => {
  it('失敗した送信の印は、読み直しても残る。前からあるプロジェクトには無い', async () => {
    const store = createProjectStore(root);
    const p = await store.create('api');
    expect((await store.get(p.id))?.finishing).toBeUndefined();
    await store.save({ ...p, needsRetry: true, finishing: true });
    expect((await store.get(p.id))?.finishing).toBe(true);
  });
});

describe('toData', () => {
  it('Claude に送る会話の生データを外す（ユーザーが打った文の記録も画面に渡さない）', async () => {
    const store = createProjectStore(root);
    const p = await store.create('api');
    const view = toData({
      ...p,
      history: [{ role: 'user', content: 'x' }],
      sendStart: { from: 0, answerId: null },
      finishing: true,
    });
    expect(view).not.toHaveProperty('finishing');
    expect(view).not.toHaveProperty('history');
    expect(view).not.toHaveProperty('pendingToolResults');
    expect(view).not.toHaveProperty('pendingToolUseId');
    expect(view).not.toHaveProperty('sessionId');
    expect(view).not.toHaveProperty('retryPrompt');
    expect(view).not.toHaveProperty('sendStart');
    expect(view).not.toHaveProperty('typedTexts');
    expect(view).not.toHaveProperty('versions');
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
      media: [],
      backend: 'api',
      usage: p.usage,
    });
  });
});
