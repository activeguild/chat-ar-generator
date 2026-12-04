// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';

const create = vi.fn(async (_params: unknown, _options: unknown) => ({
  content: [{ type: 'text', text: 'こんにちは' }],
  stop_reason: 'end_turn',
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

const root = await mkdtemp(join(tmpdir(), 'instance-'));
vi.spyOn(process, 'cwd').mockReturnValue(root);
const { CLAUDE_TIMEOUT_MS, projectService } = await import('./instance');

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('projectService', () => {
  it('作業フォルダの data/・output/ を使うサービスを 1 つだけ作る', () => {
    expect(projectService()).toBe(projectService());
    expect(projectService().outputDir('x')).toBe(join(root, 'output', 'x'));
  });

  it('Claude への依頼は 120 秒で打ち切るクライアントで送る', async () => {
    const service = projectService();
    const created = await service.create();
    const result = await service.send(created.id, { kind: 'start' });
    expect(result.ok && result.value.timeline).toEqual([{ kind: 'assistant', text: 'こんにちは' }]);
    expect(constructed).toEqual([{ timeout: 120_000, maxRetries: 1 }]);
    expect(CLAUDE_TIMEOUT_MS).toBe(120_000);
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0]?.[0]).toMatchObject({ model: 'claude-opus-5-5' });
    // 送信全体の締め切りの signal を SDK に渡し、締め切りで依頼そのものを止める
    expect(create.mock.calls[0]?.[1]).toEqual({ signal: expect.any(AbortSignal) });
  });
});
