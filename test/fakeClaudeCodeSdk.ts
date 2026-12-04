import { vi } from 'vitest';
import type { ClaudeCodeSdk } from '../src/lib/chat/claudeCode';

/** Agent SDK の代わり。query は渡したメッセージをそのまま返し、呼ばれた内容を記録する */
export function fakeClaudeCodeSdk(messages: unknown[] = []) {
  const query = vi.fn((_params: { prompt: string; options: Record<string, unknown> }) =>
    (async function* () {
      for (const message of messages) yield message;
    })(),
  );
  const sdk = {
    query,
    tool: (name: string) => ({ name }),
    createSdkMcpServer: (options: object) => ({ type: 'sdk', ...options }),
  } as unknown as ClaudeCodeSdk;
  return { sdk, query };
}
