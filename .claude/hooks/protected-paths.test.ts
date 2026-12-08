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
  ])('%s は保護対象', (path) => {
    expect(isProtectedPath(path)).toBe(true);
  });

  it.each(['src/a.ts', 'README.md', '.github/pull_request_template.md'])(
    '%s は保護対象でない',
    (path) => {
      expect(isProtectedPath(path)).toBe(false);
    },
  );
});
