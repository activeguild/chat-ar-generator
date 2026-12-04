// @vitest-environment node
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BetaMessage } from '@anthropic-ai/sdk/resources/beta';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { fakeClaudeCodeSdk } from '../../../test/fakeClaudeCodeSdk';
import type { Ar360Config } from '../ar360/config';
import type { AgentDeps } from '../chat/agent';
import { createProjectStore } from '../projects/store';
import {
  createProjectService,
  defaultPaths,
  MAX_UPLOAD_BYTES,
  type ProjectService,
  SERVICE_MESSAGES,
} from './projectService';

const config: Ar360Config = {
  title: '夜の森',
  description: '',
  background: { type: 'image', file: 'pano-1.png' },
  objects: [{ shape: 'box', color: '#FFFFFF', label: '' }],
  layout: { type: 'ring', distance: 5 },
  lp: {
    layout: 'center',
    background: { type: 'solid', color: '#FBF7EF' },
    textColor: '#14213D',
    buttonColor: '#F2A541',
    buttonTextColor: '#14213D',
    heading: 'LP の見出し',
    body: 'LP の本文',
    button: '始める',
    showHowTo: true,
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
  ({ content, stop_reason }) as unknown as BetaMessage;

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
  it('ランタイムと three.js の置き場所', () => {
    expect(defaultPaths('/app')).toEqual({
      root: '/app',
      runtimeDir: '/app/runtime',
      threeDir: '/app/node_modules/three/build',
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
    });
    expect(created).not.toHaveProperty('history');
    expect(await service.list()).toEqual([
      { id: created.id, title: null, updatedAt: created.updatedAt },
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

  it('会話を進めて保存する', async () => {
    const { id } = await service.create();
    const result = await service.send(id, { kind: 'start' });
    expect(result.ok && result.value.timeline).toEqual([{ kind: 'assistant', text: 'はい' }]);
    expect(result.ok && result.value.waiting).toBe(false);
    const saved = await service.get(id);
    expect(saved.ok && saved.value.timeline).toEqual([{ kind: 'assistant', text: 'はい' }]);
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

  it('画像を保存して Claude に伝え、その画像で書き出せる', async () => {
    const { id } = await service.create();
    await service.send(id, { kind: 'start' });
    createMessage.mockResolvedValueOnce(
      reply([{ type: 'tool_use', id: 'c', name: 'set_ar_config', input: config }], 'tool_use'),
    );
    const image = png(4096, 2048);
    const result = await service.upload(id, image);
    expect(result.ok && result.value.warning).toBeNull();
    expect(result.ok && result.value.project.uploads).toEqual([
      { file: 'pano-1.png', width: 4096, height: 2048 },
    ]);
    expect(result.ok && result.value.project.publishedVersion).toBe(1);
    expect(result.ok && result.value.project.timeline).toContainEqual({
      kind: 'notice',
      text: '360 度画像（4096×2048）をアップロードしました',
    });
    expect(await readFile(join(root, 'data', 'projects', id, 'assets', 'pano-1.png'))).toEqual(
      image,
    );
    expect((await readdir(service.outputDir(id))).sort()).toEqual([
      'ar360.css',
      'ar360.js',
      'index.html',
      'pano-1.png',
      'three.core.js',
      'three.module.js',
    ]);
    expect(await readFile(join(service.outputDir(id), 'pano-1.png'))).toEqual(image);
  });

  it('自動生成の背景は画像なしで書き出す', async () => {
    const { id } = await service.create();
    const procedural = {
      ...config,
      background: {
        type: 'procedural',
        sky: { top: '#000000', middle: '#111111', horizon: '#222222' },
        stars: 0,
        celestial: 'none',
        celestialAzimuth: 0,
        mountains: { far: '#333333', near: '#444444' },
        ground: '#555555',
        gridLine: '#666666',
      },
    };
    createMessage
      .mockResolvedValueOnce(
        reply(
          [{ type: 'tool_use', id: 'c', name: 'set_ar_config', input: procedural }],
          'tool_use',
        ),
      )
      .mockResolvedValueOnce(reply([{ type: 'text', text: 'できました' }]));
    const result = await service.send(id, { kind: 'start' });
    expect(result.ok && result.value.publishedVersion).toBe(1);
    expect((await readdir(service.outputDir(id))).sort()).toEqual([
      'ar360.css',
      'ar360.js',
      'index.html',
      'three.core.js',
      'three.module.js',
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
      'pano-1.png',
      'pano-2.png',
    ]);
    expect(await readFile(join(root, 'data', 'projects', id, 'assets', 'pano-1.png'))).toEqual(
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
    expect(await readdir(service.outputDir(id))).not.toContain('pano-2.png');
    expect(await readFile(join(service.outputDir(id), 'pano-1.png'))).toEqual(first);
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
      'pano-1.png',
      'pano-2.png',
    ]);
  });

  it('JPEG は pano-<番号>.jpg として保存する', async () => {
    const { id } = await service.create();
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x01, 0x00, 0x02]);
    const result = await service.upload(id, jpeg);
    expect(result.ok && result.value.project.uploads).toEqual([
      { file: 'pano-1.jpg', width: 2, height: 1 },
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
        { content: '設定に誤りがあります:\n背景の画像 pano-1.png はアップロードされていません' },
      ],
    });
  });

  it('2:1 でない画像は保存し、注意を返す', async () => {
    const { id } = await service.create();
    const result = await service.upload(id, png(4000, 2001));
    expect(result.ok && result.value.warning).toBe(
      '横:縦が 2:1 ではないため、ゆがんで見える場合があります',
    );
  });

  it('JPEG / PNG でないか 10 MB を超える画像は保存しない', async () => {
    const { id } = await service.create();
    const bad = {
      ok: false,
      status: 400,
      error: 'JPEG か PNG の 10 MB 以下の画像を選んでください',
    };
    expect(await service.upload(id, Buffer.from('GIF89a'))).toEqual(bad);
    expect(await service.upload(id, png(2, 1, MAX_UPLOAD_BYTES + 1))).toEqual(bad);
    expect(MAX_UPLOAD_BYTES).toBe(10 * 1024 * 1024);
    await expect(readdir(join(root, 'data', 'projects', id, 'assets'))).rejects.toThrow();
    expect((await service.upload(id, png(2, 1, MAX_UPLOAD_BYTES))).ok).toBe(true);
  });

  it('Claude Code の経路のプロジェクトは Claude Code で会話を進め、専用のフォルダで動かす', async () => {
    const { sdk, query } = fakeClaudeCodeSdk([
      { type: 'system', subtype: 'init', session_id: 'session-1' },
      {
        type: 'assistant',
        session_id: 'session-1',
        message: { content: [{ type: 'text', text: 'Claude Code です' }] },
      },
      { type: 'result', subtype: 'success', session_id: 'session-1', is_error: false },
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
