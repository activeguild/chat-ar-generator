import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BetaMessage } from '@anthropic-ai/sdk/resources/beta';
import { vi } from 'vitest';
import { createProjectService, defaultPaths } from '../src/lib/server/projectService';
import { fakeClaudeCodeSdk } from './fakeClaudeCodeSdk';

export const reply = (content: unknown[], stop_reason = 'end_turn') =>
  ({
    content,
    stop_reason,
    usage: { input_tokens: 100, output_tokens: 10 },
  }) as unknown as BetaMessage;

/** 一時フォルダに data/・output/ を置くサービス。Claude への依頼は createMessage で差し替える */
export async function makeService() {
  const root = await mkdtemp(join(tmpdir(), 'route-'));
  const createMessage = vi.fn(async (_params: unknown) => reply([{ type: 'text', text: 'はい' }]));
  const service = createProjectService({
    ...defaultPaths(process.cwd()),
    root,
    createMessage,
    claudeCodeSdk: fakeClaudeCodeSdk().sdk,
    backend: 'api',
  });
  return {
    root,
    service,
    createMessage,
    cleanup: () => rm(root, { recursive: true, force: true }),
  };
}

export function png(width: number, height: number): Buffer {
  const data = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(data);
  data.write('IHDR', 12, 'ascii');
  data.writeUInt32BE(width, 16);
  data.writeUInt32BE(height, 20);
  return data;
}
