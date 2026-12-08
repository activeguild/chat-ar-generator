// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import { checkProtectedChanges, protectedChanges } from './check-protected-changes.ts';

describe('protectedChanges', () => {
  it('保護対象だけを、空行と前後の空白を除いて返す', () => {
    expect(
      protectedChanges('src/a.ts\n\n  package.json \n.claude/hooks/x.ts\nREADME.md\n'),
    ).toEqual(['package.json', '.claude/hooks/x.ts']);
  });

  it('空なら空', () => {
    expect(protectedChanges('')).toEqual([]);
  });
});

describe('checkProtectedChanges', () => {
  it('保護対象の変更が無ければ通る（承認の有無によらない）', () => {
    expect(checkProtectedChanges('src/a.ts\n', false)).toBeNull();
    expect(checkProtectedChanges('src/a.ts\n', true)).toBeNull();
  });

  it('保護対象が変更されていて承認が無ければ、ファイルを挙げて落とす', () => {
    expect(checkProtectedChanges('src/a.ts\nbiome.json\nscripts/x.ts\n', false)).toBe(
      '品質ゲート・ハーネスの設定ファイルが変更されています。人のレビューの後、PR に harness-change-approved ラベルを付けてください:\n  - biome.json\n  - scripts/x.ts',
    );
  });

  it('承認があれば通る', () => {
    expect(checkProtectedChanges('biome.json\n', true)).toBeNull();
  });
});

describe('読み込み時', () => {
  const originalArgv = process.argv;
  afterEach(() => {
    process.argv = originalArgv;
    process.exitCode = undefined;
    vi.unstubAllEnvs();
    vi.doUnmock('node:fs');
  });

  async function load(argv1: string, stdin: string, approved?: string) {
    vi.resetModules();
    process.argv = ['node', argv1];
    if (approved) vi.stubEnv('HARNESS_CHANGE_APPROVED', approved);
    vi.doMock('node:fs', () => ({ readFileSync: vi.fn(() => stdin) }));
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await import('./check-protected-changes.ts');
    return error;
  }

  it('起点でなければ何も読まない', async () => {
    const error = await load('/x/other.ts', 'biome.json\n');
    expect(error).not.toHaveBeenCalled();
    expect(process.exitCode).toBeUndefined();
  });

  it('起点で保護対象が変わっていて承認が無ければ、理由を出して exit 1', async () => {
    const error = await load('/x/check-protected-changes.ts', 'biome.json\n');
    expect(error).toHaveBeenCalledWith(expect.stringContaining('  - biome.json'));
    expect(process.exitCode).toBe(1);
  });

  it('承認（HARNESS_CHANGE_APPROVED=true）があれば通す', async () => {
    const error = await load('/x/check-protected-changes.ts', 'biome.json\n', 'true');
    expect(error).not.toHaveBeenCalled();
    expect(process.exitCode).toBeUndefined();
  });

  it('承認の値が true 以外（false など）なら通さない', async () => {
    await load('/x/check-protected-changes.ts', 'biome.json\n', 'false');
    expect(process.exitCode).toBe(1);
  });
});
