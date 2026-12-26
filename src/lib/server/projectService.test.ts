// @vitest-environment node
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BetaMessage } from '@anthropic-ai/sdk/resources/beta';
import { encode as encodeJpeg } from 'jpeg-js';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { fakeClaudeCodeSdk } from '../../../test/fakeClaudeCodeSdk';
import { itConfig } from '../../../test/imageTrackingConfig';
import { mp3File, mp4File, pngImage } from '../../../test/mediaFiles';
import { interlacedPng } from '../../../test/pngFile';
import { jpeg } from '../../../test/projectServiceFixture';
import type { Ar360Config } from '../ar360/config';
import { exampleConfig } from '../ar360/examples';
import { UPLOAD_LIMITS } from '../ar360/images';
import type { AgentDeps } from '../chat/agent';
import { BAD_QUESTION } from '../chat/tools';
import type { ImageTrackingConfig } from '../imageTracking/config';
import { imageExample } from '../imageTracking/examples';
import { createProjectStore } from '../projects/store';
import {
  createProjectService,
  defaultPaths,
  type ProjectService,
  SERVICE_MESSAGES,
} from './projectService';

// 本物で計算するが、スレッドは立てない（スレッドは makeTargetInWorker.test.ts で見る）。
// カバレッジを測りながらだと 1 枚に 1 秒近くかかるので、同じ画像は計算し直さない
vi.mock('../imageTracking/makeTargetInWorker', async () => {
  const { makeTarget } = await import('../imageTracking/target');
  const made = new Map<string, ReturnType<typeof makeTarget>>();
  return {
    makeTargetInWorker: async (data: Buffer) => {
      const key = data.toString('base64');
      const target = made.get(key) ?? makeTarget(data);
      made.set(key, target);
      return target;
    },
  };
});

// Claude が書き出すと付く種類（arType）を付けておく
const config: Ar360Config = {
  arType: 'ar360',
  title: '夜の森',
  description: '',
  background: { type: 'image', file: 'image-1.png' },
  objects: [{ shape: 'box', color: '#FFFFFF', label: '' }],
  layout: { type: 'ring', distance: 5 },
  lp: {
    align: 'center',
    verticalPosition: 'center',
    background: { type: 'solid', color: '#FBF7EF' },
    textColor: '#14213D',
    buttonColor: '#F2A541',
    buttonTextColor: '#14213D',
    font: 'gothic',
    buttonRadius: 'rounded',
    blocks: [
      { type: 'heading', text: 'LP の見出し', size: 'large' },
      { type: 'text', text: 'LP の本文' },
      { type: 'howTo' },
      { type: 'button', text: '始める' },
    ],
  },
  ui: {
    compass: 'top',
    viewToggle: 'bottom',
    sound: 'none',
    recenter: 'bottom',
    counter: 'none',
    reticle: false,
  },
  features: { findGame: false, spatialAudio: false, fireworks: false, walking: false },
};

const reply = (content: unknown[], stop_reason = 'end_turn') =>
  ({
    content,
    stop_reason,
    usage: { input_tokens: 100, output_tokens: 10 },
  }) as unknown as BetaMessage;

function png(width: number, height: number, size = 33): Buffer {
  const data = Buffer.alloc(size);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(data);
  data.write('IHDR', 12, 'ascii');
  data.writeUInt32BE(width, 16);
  data.writeUInt32BE(height, 20);
  return data;
}

let root: string;
let service: ProjectService;
let createMessage: Mock<AgentDeps['createMessage']>;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'service-'));
  createMessage = vi.fn<AgentDeps['createMessage']>(async () =>
    reply([{ type: 'text', text: 'はい' }]),
  );
  const paths = defaultPaths(process.cwd());
  service = createProjectService({
    ...paths,
    root,
    createMessage,
    claudeCodeSdk: fakeClaudeCodeSdk().sdk,
    backend: 'api',
  });
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('defaultPaths', () => {
  it('ランタイム・three.js・画像トラッキングのエンジンの置き場所', () => {
    expect(defaultPaths('/app')).toEqual({
      root: '/app',
      runtimeDir: '/app/runtime',
      threeDir: '/app/node_modules/three/build',
      scenesDir: '/app/assets/scenes',
      engineDir: '/app/vendor/8thwall',
      examplesDir: '/app/assets/examples',
    });
  });
});

describe('projectService', () => {
  it('作って、一覧と 1 件を返す', async () => {
    const created = await service.create();
    expect(created).toMatchObject({
      title: null,
      timeline: [],
      publishedVersion: 0,
      backend: 'api',
      waiting: false,
      blockedReason: null,
      awaitingStart: true,
    });
    expect(created).not.toHaveProperty('history');
    expect(await service.list()).toEqual([
      {
        id: created.id,
        title: null,
        updatedAt: created.updatedAt,
        arType: null,
        published: false,
        thumbnail: null,
      },
    ]);
    expect(await service.get(created.id)).toEqual({ ok: true, value: created });
  });

  it('無いプロジェクトは 404', async () => {
    const missing = { ok: false, status: 404, error: 'プロジェクトが見つかりません' };
    expect(SERVICE_MESSAGES.notFound).toBe('プロジェクトが見つかりません');
    expect(await service.get('00000000-0000-4000-8000-000000000000')).toEqual(missing);
    expect(await service.get('../etc')).toEqual(missing);
    expect(await service.send('00000000-0000-4000-8000-000000000000', { kind: 'start' })).toEqual(
      missing,
    );
    expect(await service.upload('00000000-0000-4000-8000-000000000000', png(2, 1))).toEqual(
      missing,
    );
  });

  it('例から作ると、Claude を呼ばずに書き出し、開始の前の状態で返す', async () => {
    const created = await service.create('ourStory');
    const config = exampleConfig('ourStory');
    expect(created).toMatchObject({
      title: 'わたしたちの歩み',
      config,
      publishedVersion: 1,
      timeline: [{ kind: 'user', text: '例「わたしたちの歩み」から始めます' }],
      awaitingStart: true,
    });
    expect(createMessage).not.toHaveBeenCalled();
    const html = await readFile(join(service.outputDir(created.id), 'index.html'), 'utf8');
    expect(html).toContain('わたしたちの歩み');
    expect(await service.get(created.id)).toEqual({ ok: true, value: created });

    const sent = await service.send(created.id, { kind: 'start' });
    expect(sent).toMatchObject({ ok: true, value: { awaitingStart: false, publishedVersion: 1 } });
    expect(createMessage).toHaveBeenCalledTimes(1);
  });

  it('画像トラッキングの例から作ると、見本のかざす画像を送られた画像と同じ形で持って書き出す', async () => {
    const created = await service.create('seaCard');
    const { config } = imageExample('seaCard');
    expect(created).toMatchObject({
      title: '魚が泳ぎ出すカード',
      config,
      publishedVersion: 1,
      uploads: [{ file: 'image-1.jpg', width: 1200, height: 1600, sample: true }],
      timeline: [{ kind: 'user', text: '例「魚が泳ぎ出すカード」から始めます' }],
      awaitingStart: true,
    });
    expect(created.uploads[0]?.target?.features).toBeGreaterThan(0);
    expect(createMessage).not.toHaveBeenCalled();
    const written = await readdir(service.outputDir(created.id));
    expect(written).toEqual(
      expect.arrayContaining(['image-1.jpg', 'image-1-target.png', 'image-1-guide.png']),
    );
    const sample = await readFile(join(process.cwd(), 'assets', 'examples', 'seaCard.jpg'));
    const saved = await readFile(join(service.outputDir(created.id), 'image-1.jpg'));
    expect(saved.equals(sample)).toBe(true);
    expect(await service.list()).toMatchObject([{ arType: 'imageTracking', published: true }]);

    const copied = await service.copy(created.id);
    expect(copied).toMatchObject({
      ok: true,
      value: { config, uploads: created.uploads, title: '魚が泳ぎ出すカード（コピー）' },
    });
    // 読み直しても見本の印が残る
    expect(await service.get(created.id)).toMatchObject({
      ok: true,
      value: { uploads: [{ sample: true }] },
    });

    // ユーザーが後から送った画像には、見本の印を付けない
    const added = await service.addImage(created.id, png(2, 1), 'background');
    const uploads = added.ok ? added.value.project.uploads : [];
    expect(uploads.map(({ file, sample }) => [file, sample])).toEqual([
      ['image-1.jpg', true],
      ['image-2.png', undefined],
    ]);
  });

  it('見本のかざす画像を使えなければ例外にし、作りかけのプロジェクトを残さない', async () => {
    const examplesDir = join(root, 'examples');
    await mkdir(examplesDir);
    await writeFile(join(examplesDir, 'cakeMenu.jpg'), 'not an image');
    const broken = createProjectService({
      ...defaultPaths(process.cwd()),
      root,
      examplesDir,
      createMessage,
      claudeCodeSdk: fakeClaudeCodeSdk().sdk,
      backend: 'api',
    });
    await expect(broken.create('cakeMenu')).rejects.toThrow(
      '見本のかざす画像 cakeMenu.jpg を使えません',
    );
    await expect(broken.create('seaCard')).rejects.toThrow('seaCard.jpg');
    expect(await broken.list()).toEqual([]);
  });

  it('作りたいものを書いて作ると、書き出さずに吹き出しだけを置き、打った文として残す', async () => {
    const created = await service.createFromIdea('チラシから https://example.com/menu を開く');
    expect(created).toMatchObject({
      title: null,
      config: null,
      publishedVersion: 0,
      timeline: [
        { kind: 'user', text: '作りたいもの: チラシから https://example.com/menu を開く' },
      ],
      awaitingStart: true,
    });
    expect(createMessage).not.toHaveBeenCalled();
    const file = join(root, 'data', 'projects', created.id, 'project.json');
    expect(JSON.parse(await readFile(file, 'utf8')).typedTexts).toEqual([
      'チラシから https://example.com/menu を開く',
    ]);
  });

  it('例の書き出しに失敗したら、作りかけのプロジェクトを残さない', async () => {
    // output をファイルにして、書き出し先のフォルダを作れなくする
    await writeFile(join(root, 'output'), '');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(service.create('ourStory')).rejects.toThrow();
    // 見本のかざす画像は、書き出しの前に保存している
    await expect(service.create('seaCard')).rejects.toThrow();
    expect(await service.list()).toEqual([]);
    expect(await readdir(join(root, 'data', 'projects'))).toEqual([]);
  });

  describe('前に作った AR を元に作る', () => {
    const projectFile = (id: string) => join(root, 'data', 'projects', id, 'project.json');
    const assetsOf = (id: string) => join(root, 'data', 'projects', id, 'assets');
    const patch = async (id: string, fields: Record<string, unknown>) => {
      const saved = JSON.parse(await readFile(projectFile(id), 'utf8'));
      await writeFile(projectFile(id), JSON.stringify({ ...saved, ...fields }));
    };

    /** 画像を背景に使って書き出した 360 度のプロジェクト */
    async function published(): Promise<string> {
      const { id } = await service.create('ourStory');
      await service.addImage(id, png(2, 1), 'background');
      await patch(id, { config, title: config.title, typedTexts: ['夜の森にして'] });
      return id;
    }

    it('同じ設定と素材で書き出し、会話は新しく始める。元は変えない', async () => {
      const from = await published();
      const before = await readFile(projectFile(from), 'utf8');
      const result = await service.copy(from);
      if (!result.ok) throw new Error(result.error);
      const copy = result.value;
      expect(copy.id).not.toBe(from);
      expect(copy).toMatchObject({
        title: '夜の森（コピー）',
        config,
        publishedVersion: 1,
        timeline: [{ kind: 'user', text: '「夜の森」を元に、新しい AR を作ります' }],
        uploads: [{ file: 'image-1.png', width: 2, height: 1 }],
        usage: { inputTokens: 0, outputTokens: 0 },
        awaitingStart: true,
      });
      expect(copy.versions.map((v) => v.version)).toEqual([1]);
      expect(createMessage).not.toHaveBeenCalled();
      const html = await readFile(join(service.outputDir(copy.id), 'index.html'), 'utf8');
      expect(html).toContain('<title>夜の森</title>');
      expect(await readdir(assetsOf(copy.id))).toEqual(['image-1.png']);
      const { typedTexts } = JSON.parse(await readFile(projectFile(copy.id), 'utf8'));
      expect(typedTexts).toEqual([]);
      expect(await readFile(projectFile(from), 'utf8')).toBe(before);

      const added = await service.addImage(copy.id, png(2, 1), 'background');
      expect(added.ok && added.value.image.file).toBe('image-2.png');
      expect(await readdir(assetsOf(from))).toEqual(['image-1.png']);
    });

    it('写したものを元にしても「（コピー）」は重ねない。吹き出しは一覧の名前で出す', async () => {
      const first = await service.copy(await published());
      const second = await service.copy(first.ok ? first.value.id : '');
      expect(second.ok && second.value).toMatchObject({
        title: '夜の森（コピー）',
        timeline: [{ kind: 'user', text: '「夜の森（コピー）」を元に、新しい AR を作ります' }],
      });
    });

    it('名前の無いプロジェクトを元にしたときは、吹き出しにページのタイトルを出す', async () => {
      const from = await published();
      await patch(from, { title: null });
      const copied = await service.copy(from);
      expect(copied.ok && copied.value.timeline).toEqual([
        { kind: 'user', text: '「夜の森」を元に、新しい AR を作ります' },
      ]);
    });

    it('前の作りで書き出した AR を元にすると、元のページと変わる所を会話と Claude に知らせる', async () => {
      const from = await published();
      const sea = { type: 'procedural', water: { type: 'sea' } };
      await patch(from, { config: { ...config, background: sea }, versions: [] });
      const copied = await service.copy(from);
      if (!copied.ok) throw new Error(copied.error);
      const notice = copied.value.timeline[1];
      expect(notice?.kind === 'notice' && notice.text).toMatch(
        /^元の AR は前の作りなので、新しい AR では次のように変わります。.*近い景色の「昼の海辺」に替わります。.*360 度の背景から始まります。/,
      );
      expect(copied.value.awaitingStart).toBe(true);
      expect(copied.value.versions.map((v) => v.label)).toEqual([
        '「夜の森」を元に、新しい AR を作ります',
      ]);
      await service.send(copied.value.id, { kind: 'start' });
      expect(JSON.stringify(createMessage.mock.calls[0]?.[0].messages)).toContain(
        '元の AR から変わった所を短く伝え',
      );
    });

    it('元で変えても、写した側の設定とページは変わらない', async () => {
      const from = await published();
      const copied = await service.copy(from);
      const id = copied.ok ? copied.value.id : '';
      const page = join(service.outputDir(id), 'index.html');
      const before = [await readFile(projectFile(id), 'utf8'), await readFile(page, 'utf8')];
      const edited = { ...config, title: '朝の森' };
      const result = await service.edit(from, { target: 'lp', baseVersion: 1, config: edited });
      expect(result.ok && result.value.title).toBe('朝の森');
      expect([await readFile(projectFile(id), 'utf8'), await readFile(page, 'utf8')]).toEqual(
        before,
      );
    });

    it('別の経路で作ったプロジェクトも元にでき、いまの経路で続けられる', async () => {
      const from = await published();
      await patch(from, { backend: 'claude-code' });
      const copied = await service.copy(from);
      expect(copied.ok && copied.value).toMatchObject({ backend: 'api', blockedReason: null });
      const sent = await service.send(copied.ok ? copied.value.id : '', { kind: 'start' });
      expect(sent).toMatchObject({ ok: true, value: { awaitingStart: false } });
      expect(JSON.stringify(createMessage.mock.calls[0]?.[0].messages)).toContain(
        'ユーザーは前に作った AR「夜の森」を元に',
      );
    });

    it('無い・読めない・書き出し前・いまの決まりに合わないものは断り、何も残さない', async () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      const from = await published();
      const draft = await service.create();
      const projects = async () => (await readdir(join(root, 'data', 'projects'))).sort();
      const before = await projects();
      const refused = (status: number, message: string) => ({ ok: false, status, error: message });

      const missing = refused(404, SERVICE_MESSAGES.notFound);
      expect(await service.copy('00000000-0000-4000-8000-000000000000')).toEqual(missing);
      expect(await service.copy('../x')).toEqual(missing);
      expect(await service.copy(draft.id)).toEqual(refused(400, SERVICE_MESSAGES.notPublished));
      await patch(from, { uploads: [] });
      expect(SERVICE_MESSAGES.invalidSource).toBe(
        'この AR は、いまの決まりに合わないため元にできません',
      );
      expect(await service.copy(from)).toEqual(refused(400, SERVICE_MESSAGES.invalidSource));
      expect(error).toHaveBeenCalledWith('cannot copy:', {
        id: from,
        reason: expect.stringContaining('image-1.png'),
      });
      // 形は合うが、部品どうしの決まりに合わない設定（音の出る部品が無いのに音のボタンがある）
      await patch(from, {
        config: { ...itConfig, parts: [{ ...itConfig.parts[1], afterVideo: undefined }] },
      });
      expect(await service.copy(from)).toEqual(refused(400, SERVICE_MESSAGES.invalidSource));
      expect(error).toHaveBeenLastCalledWith('cannot copy:', {
        id: from,
        reason: expect.stringContaining('ui.sound'),
      });
      await writeFile(projectFile(from), '{');
      expect(await service.copy(from)).toEqual(refused(422, SERVICE_MESSAGES.unreadable));
      expect(await projects()).toEqual(before);
    });

    it('書き出しに失敗したら、写したファイルも残さない', async () => {
      const from = await published();
      await rm(join(root, 'output'), { recursive: true });
      await writeFile(join(root, 'output'), '');
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      await expect(service.copy(from)).rejects.toThrow('.tmp');
      // 片付けられなかったことは記録だけにし、作れなかった理由を隠さない
      expect(error).toHaveBeenCalledWith(expect.objectContaining({ code: 'ENOTDIR' }));
      expect(await readdir(join(root, 'data', 'projects'))).toEqual([from]);
    });
  });

  it('会話を進めて保存する', async () => {
    const { id } = await service.create();
    const result = await service.send(id, { kind: 'start' });
    expect(result.ok && result.value.timeline).toEqual([{ kind: 'assistant', text: 'はい' }]);
    expect(result.ok && result.value.waiting).toBe(false);
    const saved = await service.get(id);
    expect(saved.ok && saved.value.timeline).toEqual([{ kind: 'assistant', text: 'はい' }]);
    // 使用量も保存し、開き直しても残る
    expect(saved.ok && saved.value.usage).toEqual({
      inputTokens: 100,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      cacheWrite1hTokens: 0,
      outputTokens: 10,
    });
    const uploaded = await service.upload(id, png(2, 1));
    expect(uploaded.ok && uploaded.value.project.waiting).toBe(false);
  });

  it('状態に合わない入力は 400 で理由を返す', async () => {
    const { id } = await service.create();
    expect(await service.send(id, { kind: 'retry' })).toEqual({
      ok: false,
      status: 400,
      error: 'やり直す返答はありません',
    });
  });

  it('返答を待っているあいだの依頼は 409。終われば受け付ける', async () => {
    const { id } = await service.create();
    let release = () => {};
    createMessage.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve(reply([{ type: 'text', text: '1' }]));
        }),
    );
    const first = service.send(id, { kind: 'start' });
    await vi.waitFor(() => expect(createMessage).toHaveBeenCalled());
    expect(await service.get(id)).toMatchObject({ ok: true, value: { waiting: true } });
    expect(await service.send(id, { kind: 'text', text: 'a' })).toEqual({
      ok: false,
      status: 409,
      error: '前の返答を待っています',
    });
    expect(await service.upload(id, png(2, 1))).toMatchObject({ status: 409 });
    const other = await service.create();
    expect((await service.send(other.id, { kind: 'start' })).ok).toBe(true);
    release();
    expect((await first).ok).toBe(true);
    expect((await service.send(id, { kind: 'text', text: 'a' })).ok).toBe(true);
    expect(await service.get(id)).toMatchObject({ ok: true, value: { waiting: false } });
  });

  it('返答を待つ前に発言を保存し、サーバーが止まった後は再送でやり直せる', async () => {
    const { id } = await service.create();
    await service.send(id, { kind: 'start' });
    createMessage.mockImplementationOnce(() => new Promise(() => {}));
    void service.send(id, { kind: 'text', text: '夜の森' });
    await vi.waitFor(() => expect(createMessage).toHaveBeenCalledTimes(2));
    // 止まった後に起動し直したサーバー（返答待ちの記録は残らない）
    const restarted = createProjectService({
      ...defaultPaths(process.cwd()),
      root,
      createMessage,
      claudeCodeSdk: fakeClaudeCodeSdk().sdk,
      backend: 'api',
    });
    const reopened = await restarted.get(id);
    expect(reopened).toMatchObject({ ok: true, value: { waiting: false, needsRetry: true } });
    expect(reopened.ok && reopened.value.timeline.at(-1)).toEqual({ kind: 'user', text: '夜の森' });
    const retried = await restarted.send(id, { kind: 'retry' });
    expect(retried.ok && retried.value.needsRetry).toBe(false);
    // 依頼の引数は会話の配列をそのまま持つ（返答の後で伸びる）ので、ユーザーの発言の最後を見る
    const sent = createMessage.mock.calls[2]?.[0].messages.filter((m) => m.role === 'user');
    expect(sent?.at(-1)).toEqual({ role: 'user', content: [{ type: 'text', text: '夜の森' }] });
    expect(retried.ok && retried.value.timeline.filter((t) => t.kind === 'user')).toEqual([
      { kind: 'user', text: '夜の森' },
    ]);
  });

  it('別の経路で作ったプロジェクトは表示できるが、続けられない', async () => {
    const other = await createProjectStore(root).create('claude-code');
    const reason =
      'このプロジェクトは Claude Code で作ったため、いまの設定（API）では続けられません';
    expect(await service.get(other.id)).toMatchObject({
      ok: true,
      value: { backend: 'claude-code', blockedReason: reason },
    });
    const blocked = { ok: false, status: 409, error: reason };
    expect(await service.send(other.id, { kind: 'start' })).toEqual(blocked);
    expect(await service.upload(other.id, png(2, 1))).toEqual(blocked);
    expect(createMessage).not.toHaveBeenCalled();

    const cc = createProjectService({
      ...defaultPaths(process.cwd()),
      root,
      createMessage,
      claudeCodeSdk: fakeClaudeCodeSdk().sdk,
      backend: 'claude-code',
    });
    const made = await cc.create();
    expect(made).toMatchObject({ backend: 'claude-code', blockedReason: null });
    expect(await cc.get((await service.create()).id)).toMatchObject({
      value: {
        blockedReason:
          'このプロジェクトは API で作ったため、いまの設定（Claude Code）では続けられません',
      },
    });
  });

  it('読み込めないプロジェクトは 422「このプロジェクトは読み込めません」。ログに残す', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { id } = await service.create();
    await writeFile(join(root, 'data', 'projects', id, 'project.json'), '[]');
    const unreadable = { ok: false, status: 422, error: 'このプロジェクトは読み込めません' };
    expect(SERVICE_MESSAGES.unreadable).toBe('このプロジェクトは読み込めません');
    expect(await service.get(id)).toEqual(unreadable);
    expect(await service.send(id, { kind: 'start' })).toEqual(unreadable);
    expect(await service.upload(id, png(2, 1))).toEqual(unreadable);
    expect(log).toHaveBeenCalledTimes(3);
    expect(createMessage).not.toHaveBeenCalled();
  });

  it('読み込み時のそれ以外の失敗は投げる', async () => {
    const { id } = await service.create();
    await rm(join(root, 'data', 'projects', id, 'project.json'));
    await mkdir(join(root, 'data', 'projects', id, 'project.json'));
    await expect(service.get(id)).rejects.toThrow(/EISDIR/);
  });

  it('保存に失敗した例外は投げ、ロックは外す', async () => {
    const { id } = await service.create();
    await mkdir(join(root, 'data', 'projects', id, 'project.json.tmp'));
    await expect(service.send(id, { kind: 'start' })).rejects.toThrow();
    await rm(join(root, 'data', 'projects', id, 'project.json.tmp'), { recursive: true });
    expect((await service.send(id, { kind: 'start' })).ok).toBe(true);
  });

  /** 画像をアップロードして config で書き出したプロジェクト（版 1） */
  async function published() {
    const { id } = await service.create();
    await service.send(id, { kind: 'start' });
    createMessage.mockResolvedValueOnce(
      reply([{ type: 'tool_use', id: 'c', name: 'set_ar_config', input: config }], 'tool_use'),
    );
    await service.upload(id, png(4096, 2048), null);
    createMessage.mockClear();
    return id;
  }

  describe('アップロードした 360 度画像の粗い画像（scene-fast-preview.md）', () => {
    const assets = (id: string) => readdir(join(root, 'data', 'projects', id, 'assets'));

    it('R8: 背景の画像と一緒に送ると並べて保存し、書き出したページと写したプロジェクトにも入る', async () => {
      const { id } = await service.create('ourStory');
      const rough = jpeg(640, 320, 100 * 1024);
      const sent = await service.upload(id, png(4096, 2048), null, rough);
      expect(sent.ok && sent.value.project.uploads).toEqual([
        { file: 'image-1.png', width: 4096, height: 2048, bytes: 33, preview: true },
      ]);
      const added = await service.addImage(id, jpeg(4096, 2048), 'background', rough);
      expect(added.ok && added.value.image).toMatchObject({ file: 'image-2.jpg', preview: true });
      expect(await assets(id)).toEqual([
        'image-1-preview.jpg',
        'image-1.png',
        'image-2-preview.jpg',
        'image-2.jpg',
      ]);
      const path = join(root, 'data', 'projects', id, 'assets', 'image-1-preview.jpg');
      expect((await readFile(path)).equals(rough)).toBe(true);

      const view = await service.get(id);
      if (!view.ok || view.value.config === null) throw new Error('not published');
      const background = { type: 'image', file: 'image-1.png' };
      const edited = await service.edit(id, {
        target: 'scene',
        baseVersion: view.value.publishedVersion,
        config: { ...view.value.config, background },
      });
      expect(edited.ok).toBe(true);
      const images = async (of: string) =>
        (await readdir(service.outputDir(of))).filter((f) => f.startsWith('image-'));
      expect(await images(id)).toEqual(['image-1-preview.jpg', 'image-1.png']);
      const html = await readFile(join(service.outputDir(id), 'index.html'), 'utf8');
      expect(html).toContain('"panoramaPreview":"image-1-preview.jpg"');
      // R11: 写したもの・景色に変えてから戻したものにも残る
      const copy = await service.copy(id);
      expect(copy.ok && (await images(copy.value.id))).toEqual([
        'image-1-preview.jpg',
        'image-1.png',
      ]);
      const scenery = await service.edit(id, {
        target: 'scene',
        baseVersion: 2,
        config: view.value.config,
      });
      expect(scenery.ok).toBe(true);
      expect(await images(id)).toEqual([]);
      expect((await service.restore(id, 2)).ok).toBe(true);
      expect(await images(id)).toEqual(['image-1-preview.jpg', 'image-1.png']);
    });

    it('R8: LP の画像に付けて送られても保存しない', async () => {
      const { id } = await service.create();
      const added = await service.addImage(id, png(300, 200), 'lp', jpeg(640, 320));
      expect(added.ok && added.value.image).not.toHaveProperty('preview');
      expect(await assets(id)).toEqual(['image-1.png']);
    });

    it.each([
      ['PNG', png(640, 320)],
      ['画像でない', Buffer.from('rough')],
      ['幅が 640 画素を超える', jpeg(641, 320)],
      ['高さが 640 画素を超える', jpeg(320, 641)],
      ['大きさが 0', jpeg(0, 320)],
      ['100KB を超える', jpeg(640, 320, 100 * 1024 + 1)],
    ])('R10: 粗い画像が %s なら、画像だけを保存してログに残す', async (_name, rough) => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { id } = await service.create();
      const added = await service.addImage(id, png(4096, 2048), 'background', rough);
      expect(added.ok && added.value.image).toEqual({
        file: 'image-1.png',
        width: 4096,
        height: 2048,
        bytes: 33,
      });
      expect(await assets(id)).toEqual(['image-1.png']);
      expect(log).toHaveBeenCalledTimes(1);
    });
  });

  describe('addImage（編集画面から画像を足す）', () => {
    it('画像を保存して返し、Claude には送らない（会話も版も変えない）', async () => {
      const { id } = await service.create();
      await service.upload(id, png(4096, 2048), null);
      createMessage.mockClear();
      const before = await service.get(id);
      const data = png(800, 600);
      const result = await service.addImage(id, data, 'lp');
      const image = { file: 'image-2.png', width: 800, height: 600, bytes: data.length };
      expect(result.ok).toBe(true);
      expect(result.ok && result.value.image).toEqual(image);
      const project = result.ok ? result.value.project : null;
      expect(project?.uploads.at(-1)).toEqual(image);
      expect(project?.waiting).toBe(false);
      expect(project?.timeline).toEqual(before.ok && before.value.timeline);
      expect(project?.publishedVersion).toBe(0);
      expect(createMessage).not.toHaveBeenCalled();
      expect(await readFile(join(root, 'data', 'projects', id, 'assets', 'image-2.png'))).toEqual(
        data,
      );
      const saved = await service.get(id);
      expect(saved.ok && saved.value.uploads).toEqual(project?.uploads);
    });

    it('使い道ごとの上限で断り、断った画像は保存しない', async () => {
      const { id } = await service.create();
      const lpError = { ok: false, status: 400, error: SERVICE_MESSAGES.lpImage };
      expect(await service.addImage(id, png(4097, 100), 'lp')).toEqual(lpError);
      expect((await service.addImage(id, png(4096, 4096), 'lp')).ok).toBe(true);
      const tooLarge = { ok: false, status: 400, error: SERVICE_MESSAGES.tooLarge };
      expect(await service.addImage(id, png(8193, 4096), 'background')).toEqual(tooLarge);
      const bad = { ok: false, status: 400, error: SERVICE_MESSAGES.badImage };
      expect(await service.addImage(id, Buffer.from('GIF89a'), 'background')).toEqual(bad);
      const ok = await service.addImage(id, png(8192, 4096), 'background');
      expect(ok.ok && ok.value.image.file).toBe('image-2.png');
      const saved = await service.get(id);
      expect(saved.ok && saved.value.uploads.map((u) => u.file)).toEqual([
        'image-1.png',
        'image-2.png',
      ]);
    });

    it('無い・続けられない・返答待ちのプロジェクトには足さない', async () => {
      expect(
        await service.addImage('00000000-0000-4000-8000-000000000000', png(2, 1), 'lp'),
      ).toMatchObject({ ok: false, status: 404 });
      const other = await createProjectStore(root).create('claude-code');
      expect(await service.addImage(other.id, png(2, 1), 'lp')).toMatchObject({
        ok: false,
        status: 409,
      });
      const { id } = await service.create();
      let release = () => {};
      createMessage.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = () => resolve(reply([{ type: 'text', text: '1' }]));
          }),
      );
      const first = service.send(id, { kind: 'start' });
      await vi.waitFor(() => expect(createMessage).toHaveBeenCalled());
      expect(await service.addImage(id, png(2, 1), 'lp')).toEqual({
        ok: false,
        status: 409,
        error: '前の返答を待っています',
      });
      release();
      await first;
    });
  });

  describe('addMedia（編集画面から動画・声を足す。R17）', () => {
    it('動画・声を保存して返し、Claude には送らない（会話も版も変えない）', async () => {
      const { id } = await service.create();
      createMessage.mockClear();
      const clip = mp4File(10);
      const result = await service.addMedia(id, clip, 'video');
      expect(result.ok && result.value.media).toEqual({
        file: 'video-1.mp4',
        kind: 'video',
        bytes: clip.length,
        seconds: 10,
      });
      const project = result.ok ? result.value.project : null;
      expect(project?.media.map((m) => m.file)).toEqual(['video-1.mp4']);
      expect(project?.waiting).toBe(false);
      expect(project?.publishedVersion).toBe(0);
      expect(createMessage).not.toHaveBeenCalled();
      expect(
        (await readFile(join(root, 'data', 'projects', id, 'assets', 'video-1.mp4'))).equals(clip),
      ).toBe(true);
      const voice = await service.addMedia(id, mp3File(5), 'audio');
      expect(voice.ok && voice.value.media.file).toBe('audio-1.mp3');
      const saved = await service.get(id);
      expect(saved.ok && saved.value.media.map((m) => m.file)).toEqual([
        'video-1.mp4',
        'audio-1.mp3',
      ]);
    });

    it('上限（60 秒）を超える動画・声は断り、保存しない', async () => {
      const { id } = await service.create();
      expect(await service.addMedia(id, mp4File(70), 'video')).toEqual({
        ok: false,
        status: 400,
        error: SERVICE_MESSAGES.videoSeconds,
      });
      expect(await service.addMedia(id, mp3File(70), 'audio')).toEqual({
        ok: false,
        status: 400,
        error: SERVICE_MESSAGES.audio,
      });
      const saved = await service.get(id);
      expect(saved.ok && saved.value.media).toEqual([]);
    });

    it('無いプロジェクト・続けられないプロジェクト・返答を待っている間は足さない', async () => {
      expect(
        await service.addMedia('00000000-0000-4000-8000-000000000000', mp4File(1), 'video'),
      ).toMatchObject({ ok: false, status: 404 });
      const other = await createProjectStore(root).create('claude-code');
      expect(await service.addMedia(other.id, mp4File(1), 'video')).toMatchObject({
        ok: false,
        status: 409,
      });
      const { id } = await service.create();
      let release = () => {};
      createMessage.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = () => resolve(reply([{ type: 'text', text: '1' }]));
          }),
      );
      const first = service.send(id, { kind: 'start' });
      await vi.waitFor(() => expect(createMessage).toHaveBeenCalled());
      expect(await service.addMedia(id, mp4File(1), 'video')).toEqual({
        ok: false,
        status: 409,
        error: '前の返答を待っています',
      });
      release();
      await first;
      const saved = await service.get(id);
      expect(saved.ok && saved.value.media).toEqual([]);
    });
  });

  describe('edit（手で編集して確定）', () => {
    const edited: Ar360Config = {
      ...config,
      title: '星の森',
      lp: { ...config.lp, textColor: '#FFFFFF' },
    };

    it('検証して書き出し、版を上げて保存し、Claude に知らせて返答を受け取る', async () => {
      const id = await published();
      createMessage.mockResolvedValueOnce(reply([{ type: 'text', text: '受け取りました' }]));
      const result = await service.edit(id, { target: 'lp', baseVersion: 1, config: edited });
      expect(result.ok).toBe(true);
      const project = result.ok ? result.value : null;
      expect(project?.config).toEqual(edited);
      expect(project?.title).toBe('星の森');
      expect(project?.publishedVersion).toBe(2);
      expect(project?.waiting).toBe(false);
      expect(project?.timeline.slice(-2)).toEqual([
        { kind: 'user', text: 'LP を手で編集しました' },
        { kind: 'assistant', text: '受け取りました' },
      ]);
      // 依頼の引数は会話の配列そのもの（後から返答が足される）なので、最後のユーザーの発言を見る
      const sent = createMessage.mock.calls[0]?.[0].messages.findLast((m) => m.role === 'user')
        ?.content as { text: string }[];
      expect(sent.at(-1)?.text).toContain('変わった項目: title、lp.textColor');
      expect(sent.at(-1)?.text).toContain('（バージョン 2）');
      expect(await readFile(join(service.outputDir(id), 'index.html'), 'utf8')).toContain(
        '<title>星の森</title>',
      );
      const saved = await service.get(id);
      expect(saved.ok && saved.value.config).toEqual(edited);
    });

    it('Claude の呼び出しが失敗しても、編集は保存・書き出し済みのまま再送できる', async () => {
      const id = await published();
      vi.spyOn(console, 'error').mockImplementation(() => {});
      createMessage.mockRejectedValueOnce(new Error('network'));
      const result = await service.edit(id, { target: 'scene', baseVersion: 1, config: edited });
      expect(result.ok && result.value.needsRetry).toBe(true);
      expect(result.ok && result.value.publishedVersion).toBe(2);
      const saved = await service.get(id);
      expect(saved.ok && saved.value.config).toEqual(edited);
      createMessage.mockResolvedValueOnce(reply([{ type: 'text', text: 'はい' }]));
      const retried = await service.send(id, { kind: 'retry' });
      const resent = createMessage.mock.calls[1]?.[0].messages.findLast((m) => m.role === 'user')
        ?.content as { text: string }[];
      expect(resent.at(-1)?.text).toContain('3D を手で編集し、確定しました');
      expect(retried.ok && retried.value.needsRetry).toBe(false);
      // 再送は知らせを送り直すだけで、書き出し直さない
      expect(retried.ok && retried.value.publishedVersion).toBe(2);
      expect(result.ok && result.value.timeline.at(-1)).toEqual({
        kind: 'error',
        text: 'Claude からの返答を受け取れませんでした。もう一度送ってください',
      });
    });

    it('編集を始めた版が古ければ 409 で保存しない', async () => {
      const id = await published();
      expect(SERVICE_MESSAGES.staleEdit).toBe('編集中に設定が変わりました。開き直してください');
      for (const baseVersion of [0, 2]) {
        expect(await service.edit(id, { target: 'lp', baseVersion, config: edited })).toEqual({
          ok: false,
          status: 409,
          error: SERVICE_MESSAGES.staleEdit,
        });
      }
      const saved = await service.get(id);
      expect(saved.ok && saved.value.config).toEqual(config);
      expect(createMessage).not.toHaveBeenCalled();
    });

    it('押した物を指す文は、選んだときの版と違えば 409 で Claude に送らない。同じ版なら送る', async () => {
      const id = await published();
      const text = '3 番目の物（星）を消してください。';
      for (const baseVersion of [0, 2]) {
        expect(await service.send(id, { kind: 'text', text, baseVersion })).toEqual({
          ok: false,
          status: 409,
          error:
            '送る前に AR が変わり、「3 番目」のような指し方が別の物になっているかもしれません。入力欄を空にして、直したい物をもう一度押してください',
        });
      }
      expect(createMessage).not.toHaveBeenCalled();
      createMessage.mockResolvedValueOnce(reply([{ type: 'text', text: '消しました' }]));
      const sent = await service.send(id, { kind: 'text', text, baseVersion: 1 });
      expect(sent.ok && sent.value.timeline.at(-1)).toMatchObject({ text: '消しました' });
    });

    it('まだ書き出していなければ 400', async () => {
      const { id } = await service.create();
      expect(await service.edit(id, { target: 'lp', baseVersion: 0, config })).toEqual({
        ok: false,
        status: 400,
        error: 'まだ設定を書き出していません',
      });
    });

    it('設定の誤り・アップロードしていない画像は 400 で理由を返し、保存しない', async () => {
      const id = await published();
      const bad = await service.edit(id, {
        target: 'lp',
        baseVersion: 1,
        config: { ...config, title: '' },
      });
      expect(bad.ok).toBe(false);
      expect(!bad.ok && bad.status).toBe(400);
      expect(!bad.ok && bad.error).toMatch(/^設定に誤りがあります:\ntitle: /);
      // 省いた撮影ボタンを前の値で補うのは Claude の書き出しだけ。手で直した設定は送られたとおりに確かめる
      const caption = await service.edit(id, {
        target: 'scene',
        baseVersion: 1,
        config: { ...edited, ui: { ...edited.ui, photo: undefined, photoCaption: 'あ' } },
      });
      expect(caption).toMatchObject({
        ok: false,
        error: expect.stringContaining(
          'ui.photoCaption: 写真の文字は撮影ボタン（ui.photo）を上か下に出すときだけ入れられます',
        ),
      });
      const missing = await service.edit(id, {
        target: 'scene',
        baseVersion: 1,
        config: { ...config, background: { type: 'image', file: 'image-9.png' } },
      });
      expect(missing).toEqual({
        ok: false,
        status: 400,
        error: '設定に誤りがあります:\n背景の画像 image-9.png はアップロードされていません',
      });
      const saved = await service.get(id);
      expect(saved.ok && saved.value.publishedVersion).toBe(1);
      expect(createMessage).not.toHaveBeenCalled();
    });

    it('無いプロジェクトは 404。返答待ちのあいだは 409', async () => {
      expect(
        await service.edit('00000000-0000-4000-8000-000000000000', {
          target: 'lp',
          baseVersion: 1,
          config,
        }),
      ).toMatchObject({ ok: false, status: 404 });
      const id = await published();
      let release = () => {};
      createMessage.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = () => resolve(reply([{ type: 'text', text: 'はい' }]));
          }),
      );
      const pending = service.send(id, { kind: 'text', text: '森' });
      await vi.waitFor(() => expect(createMessage).toHaveBeenCalled());
      expect(await service.edit(id, { target: 'lp', baseVersion: 1, config: edited })).toEqual({
        ok: false,
        status: 409,
        error: SERVICE_MESSAGES.busy,
      });
      release();
      await pending;
    });
  });

  describe('restore（前に書き出した内容に戻す）', () => {
    const edited: Ar360Config = { ...config, title: '星の森' };
    const html = (id: string) => readFile(join(service.outputDir(id), 'index.html'), 'utf8');

    async function twoVersions() {
      const id = await published();
      await service.edit(id, { target: 'lp', baseVersion: 1, config: edited });
      createMessage.mockClear();
      return id;
    }

    it('新しい版として書き出し、Claude に知らせる。戻す前の内容も残り、戻り直せる', async () => {
      const id = await twoVersions();
      expect(await html(id)).toContain('<title>星の森</title>');
      const result = await service.restore(id, 1);
      const project = result.ok ? result.value : null;
      expect(project).toMatchObject({ config, title: config.title, publishedVersion: 3 });
      expect(project).toMatchObject({ waiting: false, restoring: null });
      expect(project?.timeline.slice(-2)).toEqual([
        { kind: 'user', text: 'バージョン 1 に戻しました' },
        { kind: 'assistant', text: 'はい' },
      ]);
      expect(project?.versions.map((v) => [v.version, v.label])).toEqual([
        [3, 'バージョン 1 に戻しました'],
        [2, 'LP を手で編集しました'],
        [1, '画像（4096×2048）をアップロードしました'],
      ]);
      expect(project?.versions[0]).not.toHaveProperty('config');
      expect(await html(id)).toContain(`<title>${config.title}</title>`);
      const sent = createMessage.mock.calls[0]?.[0].messages.findLast((m) => m.role === 'user')
        ?.content as { text: string }[];
      expect(sent.at(-1)?.text).toContain('バージョン 1 の内容に戻しました');
      expect(sent.at(-1)?.text).toContain('（バージョン 3）。変わった項目: title');

      const again = await service.restore(id, 2);
      expect(again).toMatchObject({ ok: true, value: { config: edited, publishedVersion: 4 } });
      expect(await html(id)).toContain('<title>星の森</title>');
      expect(await service.get(id)).toEqual(again);
    });

    it('色で描いた背景の前の作りの AR は、書き出し直すまで変わる所を見せ、書き出し・戻すと近い景色になる（scene-background.md の R5）', async () => {
      const id = await twoVersions();
      const file = join(root, 'data', 'projects', id, 'project.json');
      const now = JSON.parse(await readFile(file, 'utf8'));
      const background = { type: 'procedural', water: { type: 'sea' } };
      const old = {
        ...now,
        config: { ...now.config, background },
        versions: now.versions.map((v: { config: object }) => ({
          ...v,
          config: { ...v.config, background },
          startsOnScene: undefined,
        })),
      };
      await writeFile(file, JSON.stringify(old));
      const beach = { type: 'scene', scene: 'beach-day' } as const;
      const notes = async () => {
        const project = await service.get(id);
        return project.ok ? project.value.versions.map((v) => v.note?.slice(0, 38)) : [];
      };
      const NOTE = '色で描く背景は使えなくなったので、背景が近い景色の「昼の海辺」に替わり';
      expect((await notes()).map((note) => note?.startsWith(NOTE))).toEqual([true, true]);

      // 断られた設定・書き出しの失敗では、変わる所を見せたままにする
      const painted = { ...edited, background } as unknown as Ar360Config;
      const refused = await service.edit(id, { target: 'lp', baseVersion: 2, config: painted });
      expect(refused).toMatchObject({ ok: false, status: 400 });
      expect((await notes()).map((note) => note?.startsWith(NOTE))).toEqual([true, true]);

      const confirmed = await service.edit(id, {
        target: 'lp',
        baseVersion: 2,
        config: { ...edited, background: beach },
      });
      expect(confirmed).toMatchObject({ ok: true, value: { config: { background: beach } } });
      expect(await readdir(service.outputDir(id))).toContain('scene-beach-day.jpg');
      expect((await notes()).map((note) => note !== undefined)).toEqual([false, true, true]);

      const restored = await service.restore(id, 1);
      expect(restored).toMatchObject({
        ok: true,
        value: { config: { ...config, background: beach }, publishedVersion: 4 },
      });
      expect((await notes()).map((note) => note !== undefined)).toEqual([false, false, true, true]);
    });

    it('Claude の呼び出しが失敗しても、戻した内容は書き出し済みのまま再送できる', async () => {
      const id = await twoVersions();
      vi.spyOn(console, 'error').mockImplementation(() => {});
      createMessage.mockRejectedValueOnce(new Error('network'));
      expect(await service.restore(id, 1)).toMatchObject({
        ok: true,
        value: { config, publishedVersion: 3, needsRetry: true },
      });
      expect(await service.send(id, { kind: 'retry' })).toMatchObject({
        ok: true,
        value: { config, publishedVersion: 3, needsRetry: false },
      });
      expect(JSON.stringify(createMessage.mock.calls[1]?.[0].messages)).toContain(
        'バージョン 1 の内容に戻しました',
      );
    });

    it('手の編集・戻した内容は、その返答の中で Claude が書き出し直しても残る', async () => {
      const id = await published();
      const republish = (title: string) =>
        reply(
          [{ type: 'tool_use', id: title, name: 'set_ar_config', input: { ...config, title } }],
          'tool_use',
        );
      const list = async () => {
        const got = await service.get(id);
        return got.ok ? got.value.versions.map((v) => v.version) : [];
      };
      createMessage.mockResolvedValueOnce(republish('春の森'));
      await service.edit(id, { target: 'lp', baseVersion: 1, config: edited });
      expect(await list()).toEqual([3, 2, 1]);
      createMessage.mockResolvedValueOnce(republish('夏の森'));
      await service.restore(id, 2);
      expect(await list()).toEqual([5, 4, 3, 2, 1]);
      expect(await service.restore(id, 4)).toMatchObject({ ok: true, value: { config: edited } });
    });

    it('1 回の返答で何度も書き出したら、最後の 1 つだけを残す', async () => {
      const id = await published();
      for (const title of ['春の森', '夏の森']) {
        const input = { ...config, title };
        createMessage.mockResolvedValueOnce(
          reply([{ type: 'tool_use', id: title, name: 'set_ar_config', input }], 'tool_use'),
        );
      }
      await service.send(id, { kind: 'text', text: '季節を変えて' });
      const data = JSON.parse(
        await readFile(join(root, 'data', 'projects', id, 'project.json'), 'utf8'),
      );
      expect(
        data.versions.map((v: { version: number; config: Ar360Config }) => [
          v.version,
          v.config.title,
        ]),
      ).toEqual([
        [1, config.title],
        [3, '夏の森'],
      ]);
    });

    it('別の経路で作ったプロジェクトは 409 で、何も変えない', async () => {
      const store = createProjectStore(root);
      const other = await store.create('claude-code');
      const result = await service.restore(other.id, 1);
      expect(result).toMatchObject({ ok: false, status: 409 });
      expect(!result.ok && result.error).toContain('Claude Code で作ったため');
      expect(await store.get(other.id)).toEqual(other);
    });

    it('ボタンを出したときの版から進んでいたら 409 で、間に入った手の編集を消さない', async () => {
      const id = await twoVersions();
      const file = join(root, 'data', 'projects', id, 'project.json');
      const before = await readFile(file, 'utf8');
      for (const baseVersion of [1, 3]) {
        expect(await service.restore(id, 1, baseVersion)).toEqual({
          ok: false,
          status: 409,
          error: 'この後に内容が変わったため、戻しませんでした。戻す版を選んでください',
        });
      }
      expect(await readFile(file, 'utf8')).toBe(before);
      expect(await service.restore(id, 1, 2)).toMatchObject({
        ok: true,
        value: { config, publishedVersion: 3 },
      });
    });

    it('残っていない版・いまの版・いまの決まりに合わない版は 400 で、何も変えない', async () => {
      const id = await twoVersions();
      const file = join(root, 'data', 'projects', id, 'project.json');
      const data = JSON.parse(await readFile(file, 'utf8'));
      const image = { ...config, background: { type: 'image', file: 'image-9.png' } };
      data.versions.push(
        { version: 8, savedAt: data.updatedAt, label: 'a', config: { radius: 5 } },
        { version: 9, savedAt: data.updatedAt, label: 'a', config: image },
      );
      await writeFile(file, JSON.stringify(data));
      const before = await readFile(file, 'utf8');
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      const refused = async (version: number) => {
        const result = await service.restore(id, version);
        return result.ok ? null : [result.status, result.error];
      };
      expect(await refused(7)).toEqual([400, 'このバージョンはもう残っていません']);
      expect(await refused(2)).toEqual([400, 'このバージョンは、いまの内容です']);
      const invalid = 'この内容は、いまの決まりに合わないため戻せません';
      expect(await refused(8)).toEqual([400, invalid]);
      expect(await refused(9)).toEqual([400, invalid]);
      expect(error).toHaveBeenCalledTimes(2);
      expect(error).toHaveBeenLastCalledWith('cannot restore:', {
        id,
        version: 9,
        reason: expect.stringContaining('image-9.png'),
      });
      expect(await readFile(file, 'utf8')).toBe(before);
      expect(createMessage).not.toHaveBeenCalled();
    });

    it('無いプロジェクトは 404。返答待ちのあいだは 409', async () => {
      expect(await service.restore('00000000-0000-4000-8000-000000000000', 1)).toMatchObject({
        ok: false,
        status: 404,
      });
      const id = await twoVersions();
      let release = () => {};
      createMessage.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = () => resolve(reply([{ type: 'text', text: 'はい' }]));
          }),
      );
      const pending = service.send(id, { kind: 'text', text: '森' });
      await vi.waitFor(() => expect(createMessage).toHaveBeenCalled());
      expect(await service.restore(id, 1)).toEqual({
        ok: false,
        status: 409,
        error: SERVICE_MESSAGES.busy,
      });
      expect(await service.get(id)).toMatchObject({ value: { waiting: true, restoring: null } });
      release();
      await pending;
    });

    it('戻している間は、どの版に戻しているかを画面に返す（会話に吹き出しが出る前から）', async () => {
      const id = await twoVersions();
      const restore = service.restore(id, 1);
      expect(await service.get(id)).toMatchObject({
        value: { waiting: true, restoring: 1, publishedVersion: 2 },
      });
      await restore;
      expect(await service.get(id)).toMatchObject({ value: { waiting: false, restoring: null } });
    });
  });

  it('画像を保存して Claude に伝え、その画像で書き出せる', async () => {
    const { id } = await service.create();
    await service.send(id, { kind: 'start' });
    createMessage.mockResolvedValueOnce(
      reply([{ type: 'tool_use', id: 'c', name: 'set_ar_config', input: config }], 'tool_use'),
    );
    const image = png(4096, 2048);
    const result = await service.upload(id, image, null);
    expect(result.ok && Object.keys(result.value)).toEqual(['project']);
    expect(result.ok && result.value.project.uploads).toEqual([
      { file: 'image-1.png', width: 4096, height: 2048, bytes: image.length },
    ]);
    expect(result.ok && result.value.project.publishedVersion).toBe(1);
    expect(result.ok && result.value.project.timeline).toContainEqual({
      kind: 'notice',
      text: '画像（4096×2048）をアップロードしました',
    });
    expect(await readFile(join(root, 'data', 'projects', id, 'assets', 'image-1.png'))).toEqual(
      image,
    );
    expect((await readdir(service.outputDir(id))).sort()).toEqual([
      'ambient-sound.js',
      'ambient.js',
      'ar360.css',
      'ar360.js',
      'auto-look.js',
      'clear-sound.js',
      'come-back.js',
      'context-lost.js',
      'find-hint.js',
      'firework-shapes.js',
      'found-list.js',
      'frame-pace.js',
      'image-1.png',
      'index.html',
      'link-line.js',
      'look-hint.js',
      'lp-compare.js',
      'lp-countdown.js',
      'lp-scenery.js',
      'lp-scroll-in.js',
      'lp-share.js',
      'lp-start-button.js',
      'open-on-phone.js',
      'part-info.js',
      'photo-frame.js',
      'photo-paper.js',
      'photo-qr-load.js',
      'photo-qr.js',
      'photo-timer.js',
      'pick-up.js',
      'qrcode.js',
      'scenery-tour.js',
      'scratch-surface.js',
      'scratch.js',
      'shapes.js',
      'share-url.js',
      'spark-points.js',
      'tap-burst.js',
      'tap-sound.js',
      'three.core.js',
      'three.module.js',
      'wake-lock.js',
    ]);
    expect(await readFile(join(service.outputDir(id), 'image-1.png'))).toEqual(image);
  });

  it('用意した景色の背景は、その画像だけを入れて書き出す', async () => {
    const { id } = await service.create();
    const scenery = {
      ...config,
      background: { type: 'scene', scene: 'magic-forest' },
    };
    createMessage
      .mockResolvedValueOnce(
        reply([{ type: 'tool_use', id: 'c', name: 'set_ar_config', input: scenery }], 'tool_use'),
      )
      .mockResolvedValueOnce(reply([{ type: 'text', text: 'できました' }]));
    const result = await service.send(id, { kind: 'start' });
    expect(result.ok && result.value.publishedVersion).toBe(1);
    expect((await readdir(service.outputDir(id))).sort()).toEqual([
      'ambient-sound.js',
      'ambient.js',
      'ar360.css',
      'ar360.js',
      'auto-look.js',
      'clear-sound.js',
      'come-back.js',
      'context-lost.js',
      'find-hint.js',
      'firework-shapes.js',
      'found-list.js',
      'frame-pace.js',
      'index.html',
      'link-line.js',
      'look-hint.js',
      'lp-compare.js',
      'lp-countdown.js',
      'lp-scenery.js',
      'lp-scroll-in.js',
      'lp-share.js',
      'lp-start-button.js',
      'open-on-phone.js',
      'part-info.js',
      'photo-frame.js',
      'photo-paper.js',
      'photo-qr-load.js',
      'photo-qr.js',
      'photo-timer.js',
      'pick-up.js',
      'qrcode.js',
      'scene-magic-forest-preview.jpg',
      'scene-magic-forest.jpg',
      'scenery-tour.js',
      'scratch-surface.js',
      'scratch.js',
      'shapes.js',
      'share-url.js',
      'spark-points.js',
      'tap-burst.js',
      'tap-sound.js',
      'three.core.js',
      'three.module.js',
      'wake-lock.js',
    ]);
  });

  it('次にアップロードした画像は別の名前で保存し、断れば前の画像のまま書き出す', async () => {
    const { id } = await service.create();
    await service.send(id, { kind: 'start' });
    const first = png(4096, 2048);
    createMessage.mockResolvedValueOnce(
      reply([{ type: 'tool_use', id: 'c', name: 'set_ar_config', input: config }], 'tool_use'),
    );
    await service.upload(id, first);
    const second = png(2048, 1024);
    const result = await service.upload(id, second);
    expect(result.ok && result.value.project.uploads.map((u) => u.file)).toEqual([
      'image-1.png',
      'image-2.png',
    ]);
    expect(await readFile(join(root, 'data', 'projects', id, 'assets', 'image-1.png'))).toEqual(
      first,
    );
    // 色だけを変えて書き出し直しても、背景は設定で指した 1 枚目のまま
    createMessage.mockResolvedValueOnce(
      reply(
        [
          {
            type: 'tool_use',
            id: 'd',
            name: 'set_ar_config',
            input: { ...config, objects: [{ shape: 'box', color: '#000000', label: '' }] },
          },
        ],
        'tool_use',
      ),
    );
    await service.send(id, { kind: 'text', text: '元の画像のままで、色は黒に' });
    expect(await readdir(service.outputDir(id))).not.toContain('image-2.png');
    expect(await readFile(join(service.outputDir(id), 'image-1.png'))).toEqual(first);
  });

  it('幅か高さのどちらかが 0 の画像は受け付けない', async () => {
    const { id } = await service.create();
    for (const [w, h] of [
      [0, 1],
      [1, 0],
    ] as const) {
      expect(await service.upload(id, png(w, h))).toEqual({
        ok: false,
        status: 400,
        error: SERVICE_MESSAGES.badImage,
      });
    }
    expect((await service.upload(id, png(1, 1))).ok).toBe(true);
  });

  it('画素数は幅 8192・高さ 4096 まで', async () => {
    const { id } = await service.create();
    const tooLarge = { ok: false, status: 400, error: '画像は 8192×4096 画素以下にしてください' };
    expect(SERVICE_MESSAGES.tooLarge).toBe('画像は 8192×4096 画素以下にしてください');
    expect(await service.upload(id, png(8193, 4096))).toEqual(tooLarge);
    expect(await service.upload(id, png(8192, 4097))).toEqual(tooLarge);
    expect((await service.upload(id, png(8192, 4096))).ok).toBe(true);
  });

  it('Claude への依頼が失敗しても、アップロードの記録は残り、次は別の名前で保存する', async () => {
    const { id } = await service.create();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    createMessage.mockRejectedValueOnce(new Error('down'));
    const first = await service.upload(id, png(4096, 2048));
    expect(first.ok && first.value.project.needsRetry).toBe(true);
    const second = await service.upload(id, png(2048, 1024));
    expect(second.ok && second.value.project.uploads.map((u) => u.file)).toEqual([
      'image-1.png',
      'image-2.png',
    ]);
  });

  it('JPEG は image-<番号>.jpg として保存する', async () => {
    const { id } = await service.create();
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x01, 0x00, 0x02]);
    const result = await service.upload(id, jpeg);
    expect(result.ok && result.value.project.uploads).toEqual([
      { file: 'image-1.jpg', width: 2, height: 1, bytes: 11 },
    ]);
  });

  it('画像が無いまま画像の背景にすると、書き出さずに Claude へエラーを返す', async () => {
    const { id } = await service.create();
    createMessage
      .mockResolvedValueOnce(
        reply([{ type: 'tool_use', id: 'c', name: 'set_ar_config', input: config }], 'tool_use'),
      )
      .mockResolvedValueOnce(reply([{ type: 'text', text: '先に画像を' }]));
    const result = await service.send(id, { kind: 'start' });
    expect(result.ok && result.value.publishedVersion).toBe(0);
    expect(createMessage.mock.calls[1]?.[0].messages[2]).toMatchObject({
      content: [
        { content: '設定に誤りがあります:\n背景の画像 image-1.png はアップロードされていません' },
      ],
    });
  });

  it('2:1 でない画像も注意を返さずに保存し、2:1 でないことは Claude に伝える', async () => {
    const { id } = await service.create();
    const result = await service.upload(id, png(4000, 2001));
    expect(result.ok && Object.keys(result.value)).toEqual(['project']);
    expect(result.ok && result.value.project.uploads.map((u) => u.file)).toEqual(['image-1.png']);
    expect(JSON.stringify(createMessage.mock.calls[0]?.[0].messages)).toContain(
      '横:縦が 2:1 ではないので、360 度背景にするとゆがみます。',
    );
  });

  describe('画像のカードからのアップロード', () => {
    it('読み取った色を保存して Claude に伝え、吹き出しは変えない（image-colors.md の R1）', async () => {
      const id = await asked();
      const colors = { main: [{ color: '#D7263D', share: 100 }], edge: '#D7263D' };
      const sent = await service.upload(id, png(300, 200), 'toolu_card', null, colors);
      expect(JSON.stringify(createMessage.mock.lastCall?.[0].messages)).toContain(
        '画像の主な色は、広い順に #D7263D（100%） です',
      );
      const texts = sent.ok && JSON.stringify(sent.value.project.timeline);
      expect(texts).toContain('画像をアップロードしました（300×200）');
      expect(texts).not.toContain('#D7263D');
      // 保存した色が、読み直しても残る（続けて断られたときに、伝えた文を組み立て直すのに使う）
      const loaded = await service.get(id);
      expect(loaded.ok && loaded.value.uploads).toEqual([
        { file: 'image-1.png', width: 300, height: 200, bytes: 33, colors },
      ]);
    });

    it('LP の画像のカードに粗い画像を付けて送られても保存しない（scene-fast-preview.md の R8）', async () => {
      const id = await asked();
      const sent = await service.upload(id, png(300, 200), 'toolu_card', jpeg(640, 320));
      expect(sent.ok && sent.value.project.uploads).toEqual([
        { file: 'image-1.png', width: 300, height: 200, bytes: 33 },
      ]);
      const assets = join(root, 'data', 'projects', id, 'assets');
      expect(await readdir(assets)).toEqual(['image-1.png']);
    });

    const card = (purpose: 'lp' | 'background' = 'lp') =>
      reply(
        [
          {
            type: 'tool_use',
            id: 'toolu_card',
            name: 'ask_user',
            input: {
              text: 'ロゴを選んでください',
              options: [],
              multiple: false,
              allowText: false,
              image: true,
              purpose,
            },
          },
        ],
        'tool_use',
      );
    const lpError = {
      ok: false,
      status: 400,
      error: 'LP の画像は JPEG か PNG の 5 MB 以下・4096×4096 画素以下にしてください',
    };
    const assets = (id: string) => join(root, 'data', 'projects', id, 'assets');

    async function asked(purpose: 'lp' | 'background' = 'lp'): Promise<string> {
      const { id } = await service.create();
      createMessage.mockResolvedValueOnce(card(purpose));
      await service.send(id, { kind: 'start' });
      return id;
    }

    it('出ている画像のカードへの回答として保存し、Claude に伝える', async () => {
      const id = await asked();
      createMessage.mockResolvedValueOnce(reply([{ type: 'text', text: 'ロゴにしました' }]));
      const image = png(512, 512);
      const result = await service.upload(id, image, 'toolu_card');
      expect(result.ok && result.value.project.uploads).toEqual([
        { file: 'image-1.png', width: 512, height: 512, bytes: image.length },
      ]);
      expect(result.ok && result.value.project.pendingQuestion).toBeNull();
      expect(result.ok && result.value.project.timeline).toContainEqual({
        kind: 'user',
        text: '画像をアップロードしました（512×512）',
      });
      expect(createMessage.mock.calls[1]?.[0].messages[2]).toMatchObject({
        content: [{ type: 'tool_result', tool_use_id: 'toolu_card' }],
      });
      expect(await readFile(join(assets(id), 'image-1.png'))).toEqual(image);
    });

    it('LP の上限（5 MB・4096×4096）を超える画像は保存しない', async () => {
      const id = await asked();
      expect(SERVICE_MESSAGES.lpImage).toBe(lpError.error);
      expect(await service.upload(id, png(4097, 100), 'toolu_card')).toEqual(lpError);
      expect(await service.upload(id, png(100, 4097), 'toolu_card')).toEqual(lpError);
      expect(await service.upload(id, png(2, 1, 5 * 1024 * 1024 + 1), 'toolu_card')).toEqual(
        lpError,
      );
      expect(await service.upload(id, Buffer.from('GIF89a'), 'toolu_card')).toEqual(lpError);
      expect(await service.upload(id, png(0, 1), 'toolu_card')).toEqual(lpError);
      await expect(readdir(assets(id))).rejects.toThrow();
      createMessage.mockResolvedValueOnce(reply([{ type: 'text', text: 'はい' }]));
      expect((await service.upload(id, png(4096, 4096, 5 * 1024 * 1024), 'toolu_card')).ok).toBe(
        true,
      );
    });

    it('360 度背景のカードは背景の上限（10 MB・8192×4096）で受け付け、2:1 かどうかを伝える', async () => {
      const id = await asked('background');
      createMessage.mockResolvedValueOnce(reply([{ type: 'text', text: '背景にしました' }]));
      const photo = png(5376, 2688, 6 * 1024 * 1024);
      const result = await service.upload(id, photo, 'toolu_card');
      expect(result.ok && result.value.project.uploads).toEqual([
        { file: 'image-1.png', width: 5376, height: 2688, bytes: photo.length },
      ]);
      expect(createMessage.mock.calls[1]?.[0].messages[2]).toMatchObject({
        content: [
          {
            type: 'tool_result',
            tool_use_id: 'toolu_card',
            content: expect.stringContaining('横:縦が 2:1 なので 360 度背景に使えます。'),
          },
        ],
      });
      // toEqual は Buffer を 1 バイトずつ比べ、数 MB で数秒かかる（全体で流すと既定の 5 秒を超える）
      expect((await readFile(join(assets(id), 'image-1.png'))).equals(photo)).toBe(true);
    });

    it('360 度背景のカードでも、背景の上限を超える画像は保存しない', async () => {
      const id = await asked('background');
      const bad = { ok: false, status: 400, error: SERVICE_MESSAGES.badImage };
      const large = { ok: false, status: 400, error: '画像は 8192×4096 画素以下にしてください' };
      expect(await service.upload(id, png(8193, 100), 'toolu_card')).toEqual(large);
      expect(await service.upload(id, png(100, 4097), 'toolu_card')).toEqual(large);
      expect(await service.upload(id, png(2, 1, 10 * 1024 * 1024 + 1), 'toolu_card')).toEqual(bad);
      expect(await service.upload(id, Buffer.from('GIF89a'), 'toolu_card')).toEqual(bad);
      expect(await service.upload(id, png(0, 1), 'toolu_card')).toEqual(bad);
      await expect(readdir(assets(id))).rejects.toThrow();
      createMessage.mockResolvedValueOnce(reply([{ type: 'text', text: 'はい' }]));
      const edge = png(8192, 4096, 10 * 1024 * 1024);
      const result = await service.upload(id, edge, 'toolu_card');
      expect(result.ok && result.value.project.uploads).toEqual([
        { file: 'image-1.png', width: 8192, height: 4096, bytes: edge.length },
      ]);
      expect((await readFile(join(assets(id), 'image-1.png'))).equals(edge)).toBe(true);
      expect(createMessage.mock.calls[1]?.[0].messages[2]).toMatchObject({
        content: [
          {
            type: 'tool_result',
            tool_use_id: 'toolu_card',
            content:
              '画像がアップロードされました（ファイル名 image-1.png、8192×4096）。横:縦が 2:1 なので 360 度背景に使えます。この質問の用途に、file に "image-1.png" を指定して使ってください。',
          },
        ],
      });
    });

    it('用途の無い画像のカード（前に保存したもの）は LP の上限で受け付ける', async () => {
      const id = await asked();
      const file = join(root, 'data', 'projects', id, 'project.json');
      const saved = JSON.parse(await readFile(file, 'utf8'));
      delete saved.pendingQuestion.purpose;
      await writeFile(file, JSON.stringify(saved));
      expect(await service.upload(id, png(5376, 2688), 'toolu_card')).toEqual(lpError);
    });

    it('用途を書かない画像のカードは出さず、質問の形の誤りとして Claude に返す', async () => {
      const { id } = await service.create();
      const missing = card();
      const input = (missing.content[0] as { input: Record<string, unknown> }).input;
      delete input.purpose;
      createMessage
        .mockResolvedValueOnce(missing)
        .mockResolvedValueOnce(reply([{ type: 'text', text: '直します' }]));
      const result = await service.send(id, { kind: 'start' });
      expect(result.ok && result.value.pendingQuestion).toBeNull();
      expect(createMessage.mock.calls[1]?.[0].messages[2]).toMatchObject({
        content: [
          { type: 'tool_result', tool_use_id: 'toolu_card', is_error: true, content: BAD_QUESTION },
        ],
      });
    });

    it('出ている画像のカードの用途は、読み直しても画面に返す', async () => {
      const id = await asked('background');
      const got = await service.get(id);
      expect(got.ok && got.value.pendingQuestion?.purpose).toBe('background');
      expect(got.ok && got.value.timeline.at(-1)).toMatchObject({
        kind: 'question',
        question: { purpose: 'background' },
      });
    });

    it('出ていない・画像のカードでない質問への画像は、保存せずに断る', async () => {
      const stale = { ok: false, status: 400, error: 'この質問にはもう答えられません' };
      expect(SERVICE_MESSAGES.staleQuestion).toBe(stale.error);
      const id = await asked();
      expect(await service.upload(id, png(2, 1), 'toolu_old')).toEqual(stale);
      const { id: plain } = await service.create();
      expect(await service.upload(plain, png(2, 1), 'toolu_card')).toEqual(stale);
      createMessage.mockResolvedValueOnce(
        reply(
          [
            {
              type: 'tool_use',
              id: 'toolu_text',
              name: 'ask_user',
              input: { text: '？', options: [], multiple: false, allowText: true },
            },
          ],
          'tool_use',
        ),
      );
      await service.send(plain, { kind: 'start' });
      expect(await service.upload(plain, png(2, 1), 'toolu_text')).toEqual(stale);
      await expect(readdir(assets(id))).rejects.toThrow();
      await expect(readdir(assets(plain))).rejects.toThrow();
    });
  });

  it('JPEG / PNG でないか 10 MB を超える画像は保存しない', async () => {
    const { id } = await service.create();
    const bad = {
      ok: false,
      status: 400,
      error: 'JPEG か PNG の 10 MB 以下の画像を選んでください',
    };
    expect(await service.upload(id, Buffer.from('GIF89a'))).toEqual(bad);
    // WebP・AVIF・HEIC は、送る前にブラウザが直す（image-formats.md の R5）
    for (const head of ['RIFF0000WEBPVP8 ', '\0\0\0\x10ftypavif', '\0\0\0\x10ftypheic']) {
      expect(await service.upload(id, Buffer.from(head))).toEqual(bad);
    }
    expect(await service.upload(id, png(2, 1, UPLOAD_LIMITS.bytes + 1))).toEqual(bad);
    await expect(readdir(join(root, 'data', 'projects', id, 'assets'))).rejects.toThrow();
    expect((await service.upload(id, png(2, 1, UPLOAD_LIMITS.bytes))).ok).toBe(true);
  });

  it('Claude Code の経路のプロジェクトは Claude Code で会話を進め、専用のフォルダで動かす', async () => {
    const { sdk, query } = fakeClaudeCodeSdk([
      { type: 'system', subtype: 'init', session_id: 'session-1' },
      {
        type: 'assistant',
        session_id: 'session-1',
        message: {
          id: 'msg',
          usage: { input_tokens: 0, output_tokens: 0 },
          content: [{ type: 'text', text: 'Claude Code です' }],
        },
      },
      {
        type: 'result',
        modelUsage: {},
        subtype: 'success',
        session_id: 'session-1',
        is_error: false,
      },
    ]);
    const cc = createProjectService({
      ...defaultPaths(process.cwd()),
      root,
      createMessage,
      claudeCodeSdk: sdk,
      backend: 'claude-code',
    });
    const { id } = await cc.create();
    const result = await cc.send(id, { kind: 'start' });
    expect(result.ok && result.value.timeline).toEqual([
      { kind: 'assistant', text: 'Claude Code です' },
    ]);
    expect(createMessage).not.toHaveBeenCalled();
    const workDir = join(root, 'data', 'claude-code');
    expect(query.mock.calls[0]?.[0].options.cwd).toBe(workDir);
    expect((await readdir(join(root, 'data'))).sort()).toEqual(['claude-code', 'projects']);
    const saved = JSON.parse(
      await readFile(join(root, 'data', 'projects', id, 'project.json'), 'utf8'),
    );
    expect(saved.sessionId).toBe('session-1');
    // フォルダがもうあっても、次の返答を進められる
    const second = await cc.send(id, { kind: 'text', text: '夜' });
    expect(second.ok && second.value.timeline.at(1)).toEqual({ kind: 'user', text: '夜' });
    expect(query).toHaveBeenCalledTimes(2);
  });
});

describe('projectService（画像トラッキング）', () => {
  const card = (purpose: 'target' | 'video' | 'audio') =>
    reply(
      [
        {
          type: 'tool_use',
          id: 'toolu_card',
          name: 'ask_user',
          input: {
            text: '選んでください',
            options: [],
            multiple: false,
            allowText: false,
            image: true,
            purpose,
          },
        },
      ],
      'tool_use',
    );
  const assets = (id: string) => join(root, 'data', 'projects', id, 'assets');
  // 依頼の引数は会話の配列そのもの（後から返答が足される）なので、最後のユーザーの発言を見る
  const sentAnswer = (call: number) =>
    JSON.stringify(createMessage.mock.calls[call]?.[0].messages.findLast((m) => m.role === 'user'));

  async function asked(purpose: 'target' | 'video' | 'audio', id?: string): Promise<string> {
    const project = id ?? (await service.create()).id;
    createMessage.mockResolvedValueOnce(card(purpose));
    await service.send(
      project,
      id === undefined ? { kind: 'start' } : { kind: 'text', text: '次' },
    );
    return project;
  }

  it('動画のある画像トラッキングの AR を元に作ると、動画の記録とファイルも写る', async () => {
    const id = await asked('target');
    await service.upload(id, pngImage(600, 800, true), 'toolu_card');
    const movie = mp4File(10);
    expect((await service.addMedia(id, movie, 'video')).ok).toBe(true);
    const file = join(root, 'data', 'projects', id, 'project.json');
    const saved = JSON.parse(await readFile(file, 'utf8'));
    const config = { ...itConfig, target: { file: 'image-1.png' } };
    await writeFile(file, JSON.stringify({ ...saved, config, publishedVersion: 1 }));
    const copied = await service.copy(id);
    if (!copied.ok) throw new Error(copied.error);
    expect(copied.value.media).toEqual(saved.media);
    expect((await readFile(join(assets(copied.value.id), 'video-1.mp4'))).equals(movie)).toBe(true);
    const files = await readdir(service.outputDir(copied.value.id), { recursive: true });
    expect(files.some((f) => f.endsWith('video-1.mp4'))).toBe(true);
  });

  it('画像トラッキングの AR を元に作ると、認識用の画像・リンクの URL もそのまま使える', async () => {
    const id = await asked('target');
    await service.upload(id, pngImage(600, 800, true), 'toolu_card');
    const file = join(root, 'data', 'projects', id, 'project.json');
    const saved = JSON.parse(await readFile(file, 'utf8'));
    const [, linkCard] = itConfig.parts;
    const linked = {
      ...itConfig,
      target: { file: 'image-1.png' },
      parts: [{ ...linkCard, afterVideo: undefined }],
      ui: { sound: 'none' },
    };
    await writeFile(file, JSON.stringify({ ...saved, config: linked, publishedVersion: 1 }));
    const copied = await service.copy(id);
    if (!copied.ok) throw new Error(copied.error);
    const copy = copied.value;
    expect((await readdir(assets(copy.id))).sort()).toEqual([
      'image-1-guide.png',
      'image-1-target.png',
      'image-1.png',
    ]);
    // LP の確定は、打っていない URL を断る
    const edited = await service.edit(copy.id, {
      target: 'lp',
      baseVersion: 1,
      config: { ...copy.config, title: '春のポスター' },
    });
    expect(edited).toMatchObject({ ok: true, value: { title: '春のポスター' } });
  });

  describe('かざす画像のカード', () => {
    it('保存し、認識用・案内用の画像を作り、特徴点の数を記録して Claude に伝える', async () => {
      const id = await asked('target');
      const data = pngImage(480, 660, true);
      const result = await service.upload(id, data, 'toolu_card');
      const uploads = result.ok ? result.value.project.uploads : [];
      expect(uploads).toHaveLength(1);
      expect(uploads[0]).toMatchObject({ file: 'image-1.png', width: 480, height: 660 });
      expect(uploads[0]?.target?.features).toBeGreaterThanOrEqual(200);
      expect((await readdir(assets(id))).sort()).toEqual([
        'image-1-guide.png',
        'image-1-target.png',
        'image-1.png',
      ]);
      expect(sentAnswer(1)).toContain('かざす画像として認識用のデータを作りました');
      expect(sentAnswer(1)).not.toContain('模様が少なく');
    });

    it('JPEG のかざす画像は .jpg で保存する', async () => {
      const id = await asked('target');
      const data = Buffer.alloc(480 * 660 * 4, 128);
      const jpeg = encodeJpeg({ data, width: 480, height: 660 }, 90).data;
      const result = await service.upload(id, jpeg, 'toolu_card');
      expect(result.ok && result.value.project.uploads[0]).toMatchObject({
        file: 'image-1.jpg',
        width: 480,
        height: 660,
      });
      expect((await readdir(assets(id))).sort()).toEqual([
        'image-1-guide.png',
        'image-1-target.png',
        'image-1.jpg',
      ]);
    });

    it('スマホの写真（EXIF で 90 度回す JPEG）は、見たときの向きの大きさで記録する', async () => {
      const id = await asked('target');
      const data = Buffer.alloc(660 * 480 * 4, 128);
      const raw = encodeJpeg({ data, width: 660, height: 480 }, 90).data;
      // IFD0 に Orientation = 6（90 度右に回して見る）だけを持つ EXIF
      const tiff = Buffer.from('4d4d002a00000008000101120003000000010006000000000000', 'hex');
      const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
      const head = Buffer.from([0xff, 0xe1, 0, body.length + 2]);
      const jpeg = Buffer.concat([raw.subarray(0, 2), head, body, raw.subarray(2)]);
      const result = await service.upload(id, jpeg, 'toolu_card');
      expect(result.ok && result.value.project.uploads[0]).toMatchObject({
        file: 'image-1.jpg',
        width: 480,
        height: 660,
      });
    });

    it('模様の少ない画像も保存し、認識しにくいかもしれないと Claude に伝える（R5）', async () => {
      const id = await asked('target');
      const result = await service.upload(id, pngImage(480, 660, false), 'toolu_card');
      expect(result.ok && result.value.project.uploads[0]?.target).toEqual({ features: 0 });
      expect(sentAnswer(1)).toContain('模様が少なく、認識しにくいかもしれません');
    });

    it('大きさが合わない・画像でない・読めない画像は保存しない', async () => {
      const id = await asked('target');
      const reject = (error: string) => ({ ok: false, status: 400, error });
      expect(SERVICE_MESSAGES.targetSize).toBe(
        'かざす画像は短辺 480 画素以上・長辺 640〜4096 画素にしてください',
      );
      expect(await service.upload(id, pngImage(600, 600, true), 'toolu_card')).toEqual(
        reject(SERVICE_MESSAGES.targetSize),
      );
      expect(await service.upload(id, Buffer.from('not an image'), 'toolu_card')).toEqual(
        reject(SERVICE_MESSAGES.badImage),
      );
      // 頭だけ PNG で、中身が壊れている
      expect(await service.upload(id, png(600, 800), 'toolu_card')).toEqual(
        reject(SERVICE_MESSAGES.badImage),
      );
      // 小さなファイルが 20 MB に膨らむ
      const bomb = interlacedPng(600, 800, Buffer.alloc(20_000_000));
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      expect(await service.upload(id, bomb, 'toolu_card')).toEqual(
        reject(SERVICE_MESSAGES.badImage),
      );
      expect(log).toHaveBeenLastCalledWith(
        expect.objectContaining({ code: 'ERR_BUFFER_TOO_LARGE' }),
      );
      const big = Buffer.concat([pngImage(600, 800, false), Buffer.alloc(UPLOAD_LIMITS.bytes)]);
      expect(await service.upload(id, big, 'toolu_card')).toEqual(
        reject(SERVICE_MESSAGES.badImage),
      );
      await expect(readdir(assets(id))).rejects.toMatchObject({ code: 'ENOENT' });
    });
  });

  describe('動画・声のカード', () => {
    it('動画を保存し、長さを吹き出しと Claude への回答に入れる', async () => {
      const id = await asked('video');
      createMessage.mockResolvedValueOnce(card('audio'));
      const video = mp4File(45);
      const result = await service.upload(id, video, 'toolu_card');
      expect(result.ok && result.value.project.media).toEqual([
        { file: 'video-1.mp4', kind: 'video', bytes: video.length, seconds: 45 },
      ]);
      expect(result.ok && result.value.project.timeline).toContainEqual({
        kind: 'user',
        text: '動画をアップロードしました（45 秒）',
      });
      expect(sentAnswer(1)).toContain('ファイル名 video-1.mp4、45 秒');
      expect(await readFile(join(assets(id), 'video-1.mp4'))).toEqual(video);
      // 続けて出た声のカードへ
      const voice = mp3File(5);
      const second = await service.upload(id, voice, 'toolu_card');
      expect(second.ok && second.value.project.media.map((m) => m.file)).toEqual([
        'video-1.mp4',
        'audio-1.mp3',
      ]);
      expect(second.ok && second.value.project.timeline).toContainEqual({
        kind: 'user',
        text: '声をアップロードしました（5 秒）',
      });
    });

    it('60 秒ちょうど・50 MB ちょうどの動画は受け付ける', async () => {
      const id = await asked('video');
      const base = mp4File(60);
      const exact = mp4File(60, 'avc1', 50 * 1024 * 1024 - base.length);
      expect(exact.length).toBe(50 * 1024 * 1024);
      expect((await service.upload(id, exact, 'toolu_card')).ok).toBe(true);
    });

    it('長さは秒に丸めて 60 秒以下なら受け付ける（スマホで 1:00 と出る 60.02 秒などを通す）', async () => {
      const id = await asked('video');
      const reject = (error: string) => ({ ok: false, status: 400, error });
      expect(await service.upload(id, mp4File(60.5), 'toolu_card')).toEqual(
        reject('動画は 60 秒以下にしてください'),
      );
      const ok = await service.upload(id, mp4File(60.499), 'toolu_card');
      expect(ok.ok && ok.value.project.media[0]).toMatchObject({
        file: 'video-1.mp4',
        seconds: 60.499,
      });
    });

    it('声も秒に丸めて 60 秒以下なら受け付ける', async () => {
      const id = await asked('audio');
      expect((await service.upload(id, mp3File(60.6), 'toolu_card')).ok).toBe(false);
      expect((await service.upload(id, mp3File(60.45), 'toolu_card')).ok).toBe(true);
    });

    it('断片に分けた MP4 は長さにかかわらず形の文で断り、長さの分からない MP4 は長さの文で断る', async () => {
      const id = await asked('video');
      const fragmented = {
        ok: false,
        status: 400,
        error: 'この形の MP4（断片に分けたもの）は使えません。普通の MP4 で書き出し直してください',
      };
      expect(await service.upload(id, mp4File(30, 'avc1', 0, true), 'toolu_card')).toEqual(
        fragmented,
      );
      expect(await service.upload(id, mp4File(0, 'avc1', 0, true), 'toolu_card')).toEqual(
        fragmented,
      );
      expect(await service.upload(id, mp4File(0), 'toolu_card')).toEqual({
        ok: false,
        status: 400,
        error: '動画の長さを読み取れませんでした。書き出し直した MP4 にしてください',
      });
    });

    it('MOV（ftyp が qt）は方式の文で断る', async () => {
      const id = await asked('video');
      const reject = { ok: false, status: 400, error: '動画は映像が H.264 の MP4 にしてください' };
      const mov = mp4File(10);
      mov.write('qt  ', 8, 'ascii');
      expect(await service.upload(id, mov, 'toolu_card')).toEqual(reject);
    });

    it('大きすぎる・長すぎる・H.264 でない・MP4 でない動画は保存しない', async () => {
      const id = await asked('video');
      const reject = (error: string) => ({ ok: false, status: 400, error });
      const base = mp4File(10);
      const over = mp4File(10, 'avc1', 50 * 1024 * 1024 - base.length + 1);
      expect(await service.upload(id, over, 'toolu_card')).toEqual(
        reject('動画は MP4 の 50 MB 以下にしてください'),
      );
      expect(await service.upload(id, mp4File(61), 'toolu_card')).toEqual(
        reject('動画は 60 秒以下にしてください'),
      );
      expect(await service.upload(id, mp4File(10, 'hvc1'), 'toolu_card')).toEqual(
        reject('動画は映像が H.264 の MP4 にしてください'),
      );
      expect(await service.upload(id, Buffer.from('webm'), 'toolu_card')).toEqual(
        reject(SERVICE_MESSAGES.videoCodec),
      );
      await expect(readdir(assets(id))).rejects.toMatchObject({ code: 'ENOENT' });
    });

    it('大きすぎる・長すぎる・MP3 でない声は保存しない', async () => {
      const id = await asked('audio');
      const reject = {
        ok: false,
        status: 400,
        error: '声は MP3 の 5 MB 以下・60 秒以下にしてください',
      };
      expect(SERVICE_MESSAGES.audio).toBe(reject.error);
      expect(await service.upload(id, mp3File(61), 'toolu_card')).toEqual(reject);
      const big = Buffer.concat([mp3File(5), Buffer.alloc(5 * 1024 * 1024)]);
      expect(await service.upload(id, big, 'toolu_card')).toEqual(reject);
      expect(await service.upload(id, Buffer.from('wav'), 'toolu_card')).toEqual(reject);
      expect((await service.upload(id, mp3File(60), 'toolu_card')).ok).toBe(true);
    });
  });

  it('トップで書いた文の URL は、ユーザーが打った URL としてリンクに使える（書いていない URL は断る）', async () => {
    const versionOf = async (idea: string) => {
      const { id } = await service.createFromIdea(idea);
      createMessage.mockResolvedValueOnce(card('target'));
      await service.send(id, { kind: 'start' });
      // 書いた文から作るときは、かざす画像のほかの素材（動画など）を頼まずに作りきる
      const { arType: _, parts, ...rest } = itConfig;
      const input = {
        ...rest,
        target: { file: 'image-1.png' },
        ui: { sound: 'none' },
        parts: parts.filter((p) => p.type === 'card').map((p) => ({ ...p, afterVideo: false })),
      };
      createMessage.mockResolvedValue(reply([{ type: 'text', text: 'はい' }]));
      createMessage.mockResolvedValueOnce(
        reply(
          [{ type: 'tool_use', id: 'c', name: 'set_image_tracking_config', input }],
          'tool_use',
        ),
      );
      await service.upload(id, pngImage(480, 660, true), 'toolu_card');
      const project = await service.get(id);
      return project.ok && project.value.publishedVersion;
    };
    expect(await versionOf('チラシから https://example.com/product を開く')).toBe(1);
    expect(await versionOf('チラシから https://example.com/other を開く')).toBe(0);
  });

  it('画像トラッキングの設定を書き出すと、エンジン・認識用のデータ・素材を output に置く', async () => {
    const id = await asked('target');
    await service.upload(id, pngImage(480, 660, true), 'toolu_card');
    createMessage.mockResolvedValueOnce(card('video'));
    await service.send(id, { kind: 'text', text: 'リンクは https://example.com/product です' });
    const { arType: _, ...input } = { ...itConfig, target: { file: 'image-1.png' } };
    createMessage.mockResolvedValueOnce(
      reply([{ type: 'tool_use', id: 'c', name: 'set_image_tracking_config', input }], 'tool_use'),
    );
    const result = await service.upload(id, mp4File(30), 'toolu_card');
    expect(result.ok && result.value.project.config?.arType).toBe('imageTracking');
    const files = await readdir(service.outputDir(id));
    for (const name of [
      'index.html',
      'aim-guide.js',
      'hand-fingers.js',
      'lp-compare.js',
      'lp-countdown.js',
      'lp-scroll-in.js',
      'lp-share.js',
      'lp-start-button.js',
      'open-on-phone.js',
      'part-appear.js',
      'part-info.js',
      'part-scratch.js',
      'part-shadow.js',
      'pick-up.js',
      'qrcode.js',
      'target.json',
      'xr.js',
      'xr-tracking.js',
      '8thwall-licenses.txt',
      'video-1.mp4',
    ]) {
      expect(files).toContain(name);
    }
    const target = JSON.parse(await readFile(join(service.outputDir(id), 'target.json'), 'utf8'));
    expect(target.properties).toMatchObject({ originalWidth: 480, originalHeight: 660 });
  });

  describe('edit', () => {
    it('画像トラッキングの設定を手で直して書き出す', async () => {
      const id = await publishedItWithLink();
      createMessage.mockResolvedValueOnce(reply([{ type: 'text', text: '受け取りました' }]));
      const project = await service.get(id);
      const config = project.ok ? project.value.config : null;
      const edited = { ...config, title: '新しい題名' };
      const result = await service.edit(id, { target: 'lp', baseVersion: 1, config: edited });
      expect(result.ok && result.value.config?.title).toBe('新しい題名');
      expect(result.ok && result.value.publishedVersion).toBe(2);
    });

    it('種類の違う設定は 409 で断る（古い編集画面から送られたもの）', async () => {
      const id = await publishedItWithLink();
      expect(await service.edit(id, { target: 'lp', baseVersion: 1, config })).toEqual({
        ok: false,
        status: 409,
        error: '編集画面では AR の種類を変えられません。開き直してください',
      });
    });

    it('ユーザーが打っていない URL のリンクは、編集の確定でも断り、書き出さない', async () => {
      const id = await publishedItWithLink();
      const project = await service.get(id);
      const config = project.ok ? project.value.config : null;
      const before = await readFile(join(service.outputDir(id), 'index.html'), 'utf8');
      const edited = {
        ...config,
        parts: [
          ...((config as { parts: unknown[] }).parts ?? []),
          {
            type: 'link',
            label: '公式',
            url: 'https://example.com/',
            color: '#000000',
            textColor: '#FFFFFF',
            x: 0,
            y: -0.6,
            z: 0,
            size: 0.4,
            tilt: 0,
            appear: 'fade',
          },
        ],
      };
      const result = await service.edit(id, { target: 'lp', baseVersion: 1, config: edited });
      expect(result.ok).toBe(false);
      expect(!result.ok && result.status).toBe(400);
      expect(!result.ok && result.error).toContain(
        'リンクの URL はユーザーが書いたものだけを使えます（https://example.com/ はユーザーの発言にありません',
      );
      expect(await readFile(join(service.outputDir(id), 'index.html'), 'utf8')).toBe(before);
    });

    const newLink = {
      type: 'link',
      label: '公式',
      url: 'https://example.com/new',
      color: '#000000',
      textColor: '#FFFFFF',
      x: 0,
      y: -0.6,
      z: 0,
      size: 0.4,
      tilt: 0,
      appear: 'fade',
    };

    it('画像トラッキングの「3D の編集」を確定すると、保存・書き出しして Claude に知らせる（R15）', async () => {
      const id = await publishedItWithLink();
      const project = await service.get(id);
      const config = project.ok ? (project.value.config as ImageTrackingConfig) : null;
      const edited = {
        ...config,
        parts: [config?.parts[0], { ...config?.parts[1], heading: '新商品', x: 0.5 }],
      };
      createMessage.mockResolvedValueOnce(reply([{ type: 'text', text: '受け取りました' }]));
      const result = await service.edit(id, { target: 'scene', baseVersion: 1, config: edited });
      expect(result.ok && result.value.publishedVersion).toBe(2);
      expect(result.ok && (result.value.config as ImageTrackingConfig).parts[1]).toMatchObject({
        type: 'card',
        heading: '新商品',
        x: 0.5,
      });
      expect(result.ok && result.value.timeline.at(-2)).toEqual({
        kind: 'user',
        text: '3D を手で編集しました',
      });
      const sent = JSON.stringify(createMessage.mock.calls.at(-1)?.[0]);
      expect(sent).toContain('3D を手で編集し、確定しました');
      expect(sent).toContain('parts');
    });

    it('3D の編集で打った URL は、ユーザーが打った URL として通し、以後 Claude も使える（R18）', async () => {
      const id = await publishedItWithLink();
      const project = await service.get(id);
      const config = project.ok ? (project.value.config as ImageTrackingConfig) : null;
      const edited = { ...config, parts: [...(config?.parts ?? []), newLink] };
      createMessage.mockResolvedValueOnce(reply([{ type: 'text', text: '受け取りました' }]));
      const result = await service.edit(id, { target: 'scene', baseVersion: 1, config: edited });
      expect(result.ok && result.value.publishedVersion).toBe(2);
      expect(await readFile(join(service.outputDir(id), 'index.html'), 'utf8')).toContain(
        'https://example.com/new',
      );
      // Claude が同じ URL のまま書き出し直しても断られない
      const { arType: _, ...input } = edited as ImageTrackingConfig;
      createMessage
        .mockResolvedValueOnce(
          reply(
            [{ type: 'tool_use', id: 'd', name: 'set_image_tracking_config', input }],
            'tool_use',
          ),
        )
        .mockResolvedValueOnce(reply([{ type: 'text', text: '直しました' }]));
      const next = await service.send(id, { kind: 'text', text: 'そのままで' });
      expect(next.ok && next.value.publishedVersion).toBe(3);
    });

    it('3D の編集を断ったときは、打った URL も残さない', async () => {
      const id = await publishedItWithLink();
      const project = await service.get(id);
      const config = project.ok ? (project.value.config as ImageTrackingConfig) : null;
      const links = (n: number) =>
        Array.from({ length: n }, (_, i) => ({ ...newLink, url: `https://example.com/new${i}` }));
      // カードのリンク 1 個 + ボタン 3 個 = 4 個は上限を超える
      const edited = { ...config, parts: [...(config?.parts ?? []), ...links(3)] };
      const result = await service.edit(id, { target: 'scene', baseVersion: 1, config: edited });
      expect(result.ok).toBe(false);
      expect(!result.ok && result.error).toContain('リンクは 3 個までです');
      const record = JSON.parse(
        await readFile(join(root, 'data', 'projects', id, 'project.json'), 'utf8'),
      ) as { typedTexts: string[]; publishedVersion: number };
      expect(record.typedTexts.some((t) => t.startsWith('https://example.com/new'))).toBe(false);
      expect(record.publishedVersion).toBe(1);
    });

    it('3D の編集で打った URL は、Claude への知らせが失敗しても残り、再送の後も使える', async () => {
      const id = await publishedItWithLink();
      const project = await service.get(id);
      const config = project.ok ? (project.value.config as ImageTrackingConfig) : null;
      const edited = { ...config, parts: [...(config?.parts ?? []), newLink] };
      createMessage.mockRejectedValueOnce(new Error('network'));
      const result = await service.edit(id, { target: 'scene', baseVersion: 1, config: edited });
      expect(result.ok && result.value.publishedVersion).toBe(2);
      expect(result.ok && result.value.needsRetry).toBe(true);
      const { arType: _, ...input } = edited as ImageTrackingConfig;
      createMessage.mockResolvedValueOnce(
        reply(
          [{ type: 'tool_use', id: 'r', name: 'set_image_tracking_config', input }],
          'tool_use',
        ),
      );
      createMessage.mockResolvedValueOnce(reply([{ type: 'text', text: '直しました' }]));
      const retried = await service.send(id, { kind: 'retry' });
      expect(retried.ok && retried.value.publishedVersion).toBe(3);
    });

    it('3D の編集でも、https:// で始まらない URL は断る', async () => {
      const id = await publishedItWithLink();
      const project = await service.get(id);
      const config = project.ok ? (project.value.config as ImageTrackingConfig) : null;
      const edited = {
        ...config,
        parts: [...(config?.parts ?? []), { ...newLink, url: 'http://example.com' }],
      };
      const result = await service.edit(id, { target: 'scene', baseVersion: 1, config: edited });
      expect(result.ok).toBe(false);
      expect(!result.ok && result.error).toContain('リンクは https:// で始まる URL にしてください');
    });
  });

  it('AR の種類が違う版にも、どちらの向きにも戻せる', async () => {
    const id = await publishedItWithLink();
    const image = await service.get(id);
    const first = image.ok ? image.value : null;
    const from = first?.publishedVersion ?? 0;
    const { arType: _, ...input } = exampleConfig('starHunt');
    createMessage.mockResolvedValueOnce(
      reply([{ type: 'tool_use', id: 'd', name: 'set_ar_config', input }], 'tool_use'),
    );
    await service.send(id, { kind: 'text', text: '360 度にして' });
    const files = () => readdir(service.outputDir(id));
    expect(await files()).toContain('ar360.js');
    expect(await service.restore(id, from)).toMatchObject({
      ok: true,
      value: { config: first?.config, publishedVersion: from + 2 },
    });
    expect(await files()).toContain('image-tracking.js');
    expect(await files()).not.toContain('ar360.js');
    expect(await service.restore(id, from + 1)).toMatchObject({
      ok: true,
      value: { config: exampleConfig('starHunt'), publishedVersion: from + 3 },
    });
    expect(await files()).toContain('ar360.js');
    expect(await files()).not.toContain('image-tracking.js');
  });

  async function publishedItWithLink(): Promise<string> {
    const id = await asked('target');
    await service.upload(id, pngImage(480, 660, true), 'toolu_card');
    createMessage.mockResolvedValueOnce(card('video'));
    await service.send(id, { kind: 'text', text: 'リンクは https://example.com/product' });
    const { arType: _, ...input } = { ...itConfig, target: { file: 'image-1.png' } };
    createMessage.mockResolvedValueOnce(
      reply([{ type: 'tool_use', id: 'c', name: 'set_image_tracking_config', input }], 'tool_use'),
    );
    await service.upload(id, mp4File(30), 'toolu_card');
    createMessage.mockClear();
    return id;
  }
});
