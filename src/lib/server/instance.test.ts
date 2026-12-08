// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';

const create = vi.fn(async (_params: unknown, _options: unknown) => ({
  content: [{ type: 'text', text: 'こんにちは' }],
  stop_reason: 'end_turn',
  usage: { input_tokens: 1, output_tokens: 1 },
}));
const constructed: unknown[] = [];
vi.mock('@anthropic-ai/sdk', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  default: class {
    beta = { messages: { create } };
    constructor(options: unknown) {
      constructed.push(options);
    }
  },
}));

const query = vi.fn(() =>
  (async function* () {
    yield {
      type: 'assistant',
      session_id: 's1',
      message: {
        id: 'msg',
        usage: { input_tokens: 0, output_tokens: 0 },
        content: [{ type: 'text', text: 'Claude Code です' }],
      },
    };
  })(),
);
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({
  query,
  tool: (name: string) => ({ name }),
  createSdkMcpServer: (options: object) => options,
}));

const root = await mkdtemp(join(tmpdir(), 'instance-'));
vi.spyOn(process, 'cwd').mockReturnValue(root);
const { CLAUDE_TIMEOUT_MS, createDefaultService, projectService } = await import('./instance');

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('projectService', () => {
  it('作業フォルダの data/・output/ を使うサービスを 1 つだけ作る', () => {
    expect(projectService()).toBe(projectService());
    expect(projectService().outputDir('x')).toBe(join(root, 'output', 'x'));
    // 別のアプリのモジュールと取り違えないよう、このアプリの名前のキーで置く
    const key = Symbol.for('chat-ar-generator.projectService');
    expect((globalThis as Record<symbol, unknown>)[key]).toBe(projectService());
    expect((globalThis as Record<symbol, unknown>)[Symbol.for('')]).toBeUndefined();
  });

  // 読み込み時の振る舞い（モジュールを読み直しても同じサービスを使う）を確かめるため、読み直す
  it('モジュールを読み直しても（開発サーバーの再読み込み）、同じサービスを使う', async () => {
    const first = projectService();
    vi.resetModules();
    const reloaded = await import('./instance');
    expect(reloaded.projectService()).toBe(first);
  });

  it('Claude への依頼は 120 秒で打ち切るクライアントで送る', async () => {
    const service = createDefaultService(root, { NODE_ENV: 'development', CLAUDE_BACKEND: 'api' });
    const created = await service.create();
    expect(created.backend).toBe('api');
    const result = await service.send(created.id, { kind: 'start' });
    expect(result.ok && result.value.timeline).toEqual([{ kind: 'assistant', text: 'こんにちは' }]);
    expect(constructed).toEqual([{ timeout: 120_000, maxRetries: 1 }]);
    expect(CLAUDE_TIMEOUT_MS).toBe(120_000);
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0]?.[0]).toMatchObject({ model: 'claude-opus-5-5' });
    // 送信全体の締め切りの signal を SDK に渡し、締め切りで依頼そのものを止める
    expect(create.mock.calls[0]?.[1]).toEqual({ signal: expect.any(AbortSignal) });
  });

  it('開発サーバーでは Claude Code の経路で動かす', async () => {
    const service = createDefaultService(root, { NODE_ENV: 'development' });
    const created = await service.create();
    expect(created.backend).toBe('claude-code');
    const result = await service.send(created.id, { kind: 'start' });
    expect(result.ok && result.value.timeline).toEqual([
      { kind: 'assistant', text: 'Claude Code です' },
    ]);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('本番のビルドでは API の経路', async () => {
    const service = createDefaultService(root, {
      NODE_ENV: 'production',
      CLAUDE_BACKEND: 'claude-code',
    });
    expect((await service.create()).backend).toBe('api');
  });
});
