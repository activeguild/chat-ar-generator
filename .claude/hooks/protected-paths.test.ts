// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { isProtectedPath, PROTECTED_PATHS } from './protected-paths.ts';

describe('protected-paths', () => {
  it('一覧は正規表現の配列で、1 件以上ある', () => {
    expect(PROTECTED_PATHS.length).toBeGreaterThan(10);
    expect(PROTECTED_PATHS.every((pattern) => pattern instanceof RegExp)).toBe(true);
  });

  it.each([
    'package.json',
    'biome.json',
    '.claude/hooks/run-verified.ts',
    '.github/workflows/ci.yml',
    'mutators/a.ts',
    'CLAUDE.md',
    'docs/CLAUDE.md',
  ])('%s は保護対象', (path) => {
    expect(isProtectedPath(path)).toBe(true);
  });

  it.each([
    'pnpm-lock.yaml.bak',
    'my.node-version',
    '.node-versions',
    'XCODEOWNERS',
    'CODEOWNERS.md',
    'MYCLAUDE.md',
    'CLAUDE.md.bak',
    '.github/workflowsx/a.yml',
    '.github/CODEOWNERS.md',
    '.github/dependabot.yml.bak',
    '.claude/hooksx/a.ts',
    '.claude/rulesx/a.md',
    '.claude/agentsx/a.md',
    '.claude/skillsx/a.md',
    '.claude/verificationx/a',
    '.claude/settings.jsonx',
    '.claude/settings.localx.json',
  ])('%s は保護対象でない（境界）', (path) => {
    expect(isProtectedPath(path)).toBe(false);
  });

  it.each(['src/a.ts', 'README.md', '.github/pull_request_template.md'])(
    '%s は保護対象でない',
    (path) => {
      expect(isProtectedPath(path)).toBe(false);
    },
  );
});
