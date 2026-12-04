import { describe, expect, it } from 'vitest';
import { resolveBackend } from './backend';

describe('resolveBackend', () => {
  it('開発サーバー（本番以外）は Claude Code。CLAUDE_BACKEND=api で API にできる', () => {
    expect(resolveBackend({ NODE_ENV: 'development' })).toBe('claude-code');
    expect(resolveBackend({ NODE_ENV: 'test' })).toBe('claude-code');
    expect(resolveBackend({})).toBe('claude-code');
    expect(resolveBackend({ NODE_ENV: 'development', CLAUDE_BACKEND: 'api' })).toBe('api');
    expect(resolveBackend({ NODE_ENV: 'development', CLAUDE_BACKEND: 'claude-code' })).toBe(
      'claude-code',
    );
    expect(resolveBackend({ NODE_ENV: 'development', CLAUDE_BACKEND: 'other' })).toBe(
      'claude-code',
    );
  });

  it('本番のビルドは常に API（CLAUDE_BACKEND=claude-code でも Claude Code は使わない）', () => {
    expect(resolveBackend({ NODE_ENV: 'production' })).toBe('api');
    expect(resolveBackend({ NODE_ENV: 'production', CLAUDE_BACKEND: 'claude-code' })).toBe('api');
  });
});
