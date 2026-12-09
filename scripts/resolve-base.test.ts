// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_BASE, gitRunner, main, resolveBase } from './resolve-base.ts';

type Answers = Record<string, string | null>;
const fakeGit = (answers: Answers) => (args: string[]) => answers[args.join(' ')] ?? null;

describe('resolveBase', () => {
  it('親の記録が無いブランチは origin/main', () => {
    expect(resolveBase('feature', fakeGit({}))).toBe('origin/main');
    expect(DEFAULT_BASE).toBe('origin/main');
  });

  it('親の記録が空文字でも origin/main', () => {
    expect(resolveBase('feature', fakeGit({ 'config --get branch.feature.stackParent': '' }))).toBe(
      'origin/main',
    );
  });

  it('親が記録されていて存在すれば、その親を返す', () => {
    const git = fakeGit({
      'config --get branch.b.stackParent': 'a',
      'rev-parse --verify --quiet a': 'abc123',
    });
    expect(resolveBase('b', git)).toBe('a');
  });

  it('親が記録されているのに存在しなければ、origin/main に落とさず原因を示して失敗する', () => {
    const git = fakeGit({ 'config --get branch.b.stackParent': 'gone' });
    expect(() => resolveBase('b', git)).toThrow(
      'ブランチ b の親 gone が見つかりません（git config branch.b.stackParent を直すか、--unset してください）',
    );
  });

  it('HEAD が detached（ブランチ名が HEAD）のときは origin/main', () => {
    const git = fakeGit({ 'config --get branch.HEAD.stackParent': 'a' });
    expect(resolveBase('HEAD', git)).toBe('origin/main');
  });
});

describe('gitRunner（本物の git）', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });
  const repo = () => {
    const dir = mkdtempSync(join(tmpdir(), 'resolve-base-'));
    dirs.push(dir);
    const git = (...args: string[]) =>
      execFileSync('git', args, { cwd: dir, stdio: 'pipe' }).toString();
    git('init', '-q', '-b', 'main');
    git(
      '-c',
      'user.name=t',
      '-c',
      'user.email=t@example.com',
      'commit',
      '--allow-empty',
      '-qm',
      'i',
    );
    return { dir, git };
  };

  it('標準出力の末尾の改行を除いて返す', () => {
    const { dir } = repo();
    expect(gitRunner(dir)(['rev-parse', '--abbrev-ref', 'HEAD'])).toBe('main');
  });

  it('git が失敗したら null を返す', () => {
    const { dir } = repo();
    expect(gitRunner(dir)(['config', '--get', 'branch.x.stackParent'])).toBeNull();
  });

  it('記録した親を解決できる（子は親との差分だけを基準にする）', () => {
    const { dir, git } = repo();
    git('branch', 'a');
    git('checkout', '-q', '-b', 'b');
    git('config', 'branch.b.stackParent', 'a');
    expect(resolveBase('b', gitRunner(dir))).toBe('a');
  });
});

describe('main', () => {
  it('現在のブランチの base を 1 行出して 0', () => {
    const out = vi.fn();
    const err = vi.fn();
    const git = fakeGit({
      'rev-parse --abbrev-ref HEAD': 'b',
      'config --get branch.b.stackParent': 'a',
      'rev-parse --verify --quiet a': 'abc',
    });
    expect(main(git, out, err)).toBe(0);
    expect(out.mock.calls).toEqual([['a']]);
    expect(err).not.toHaveBeenCalled();
  });

  it('ブランチ名を取れなければ（git が失敗）HEAD として origin/main', () => {
    const out = vi.fn();
    const git = (args: string[]) => (args[0] === 'config' ? 'a' : null);
    expect(main(git, out, vi.fn())).toBe(0);
    expect(out.mock.calls).toEqual([['origin/main']]);
  });

  it('親が見つからなければ、原因を標準エラーに出して 1（標準出力には何も出さない）', () => {
    const out = vi.fn();
    const err = vi.fn();
    const git = fakeGit({
      'rev-parse --abbrev-ref HEAD': 'b',
      'config --get branch.b.stackParent': 'gone',
    });
    expect(main(git, out, err)).toBe(1);
    expect(out).not.toHaveBeenCalled();
    expect(err.mock.calls[0]?.[0]).toContain('親 gone が見つかりません');
  });

  it('Error でない例外も文字列にして出す', () => {
    const err = vi.fn();
    const git = () => {
      throw 'boom';
    };
    expect(main(git, vi.fn(), err)).toBe(1);
    expect(err.mock.calls).toEqual([['boom']]);
  });
});

describe('読み込み時', () => {
  const originalArgv = process.argv;
  afterEach(() => {
    process.argv = originalArgv;
    process.exitCode = undefined;
  });

  const load = async (argv1: string) => {
    vi.resetModules();
    process.argv = ['node', argv1];
    const write = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    await import('./resolve-base.ts');
    return write;
  };

  it('起点でなければ何も出さない', async () => {
    const write = await load('/x/other.ts');
    expect(write).not.toHaveBeenCalled();
  });

  it('起点なら base を 1 行出す', async () => {
    const write = await load('/x/resolve-base.ts');
    expect(write).toHaveBeenCalledTimes(1);
    expect(String(write.mock.calls[0]?.[0])).toMatch(/^\S+\n$/);
    expect(process.exitCode).toBe(0);
  });
});

describe('package.json の mutation:diff', () => {
  it('origin/main を直接書かず、resolve-base の出力を base にする', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as {
      scripts: Record<string, string>;
    };
    expect(pkg.scripts['mutation:diff']).toBe(
      'base=$(node scripts/resolve-base.ts) && mutator --since "$base"',
    );
  });
});

describe('スキルと文書が base の解決に resolve-base を使う（積み上げ PR の仕様 R1・R4・R6）', () => {
  const read = (path: string) => readFileSync(path, 'utf8');

  it.each([
    '.claude/skills/create-pr/SKILL.md',
    '.claude/skills/qa-plan/SKILL.md',
    '.claude/skills/verify-completion/SKILL.md',
    '.claude/agents/qa-planner.md',
  ])('%s は比較の基準を resolve-base から取る', (path) => {
    const text = read(path);
    expect(text).toContain('scripts/resolve-base.ts');
    expect(text).not.toMatch(/通常 `origin\/main`/);
  });

  it('/create-pr に、親のマージ後の付け替え手順と、子 PR でも QA・レビューを省略しないことがある', () => {
    const text = read('.claude/skills/create-pr/SKILL.md');
    expect(text).toContain('git rebase --onto origin/main "$old"');
    expect(text).toContain('git merge-base <子> origin/<親>');
    expect(text).toContain('git rebase --onto <子> "$old_child" <孫>');
    expect(text).toContain('-f base=main');
    expect(text).toContain('git push --force-with-lease');
    expect(text).toContain('pnpm verify');
    expect(text).toContain('子 PR でも QA');
    expect(text).toContain('最大 3 段');
  });

  it('CLAUDE.md に、検証できる 1 単位の基準と、子 PR でも QA・レビューを省略しないことがある', () => {
    const text = read('CLAUDE.md');
    expect(text).toContain('検証できる 1 単位');
    expect(text).toContain('子 PR でも 3・5 を省略しない');
  });
});
