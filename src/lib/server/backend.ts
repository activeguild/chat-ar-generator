import type { ClaudeBackend } from '../projects/types';

/**
 * Claude とのやりとりの経路。開発サーバーは手元の Claude Code（開発者本人のログイン）、本番のビルドは API。
 * claude.ai のログインを他人向けの製品で使わせることは認められていないため、本番では Claude Code にしない
 */
export function resolveBackend(env: Record<string, string | undefined>): ClaudeBackend {
  if (env.NODE_ENV === 'production') return 'api';
  return env.CLAUDE_BACKEND === 'api' ? 'api' : 'claude-code';
}
