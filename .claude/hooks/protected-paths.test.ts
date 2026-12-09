// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { isBashGuardedPath, isProtectedPath, PROTECTED_PATHS } from './protected-paths.ts';

describe('isBashGuardedPath（Bash でも確認を挟む保護対象。コミット前から効き、CI で承認しきれない）', () => {
  it.each([
    '.claude/settings.local.json',
    '/repo/.claude/settings.local.json',
    '.claude/settings.json',
    '/repo/.claude/settings.json',
    '.claude/verification',
    '.claude/verification/',
    '.claude/verification/runs.jsonl',
    '/repo/.claude/verification/runs.jsonl',
    '.claude/hooks',
    '.claude/hooks/',
    '.claude/hooks/require-verification.ts',
    '/repo/.claude/hooks/verification-record.ts',
    '.claude/SETTINGS.local.json',
    '.CLAUDE/Settings.Json',
    '.Claude/Verification/runs.jsonl',
    '.claude/HOOKS/a.ts',
    '.claude/rules/security.md',
    '.claude/skills/a/SKILL.md',
    '.claude/agents/qa-runner.md',
    '.Claude/Rules',
    // CLAUDE.md も、書き換えた時点で次の呼び出しから効き、戻せば PR に出ない
    'CLAUDE.md',
    '/repo/CLAUDE.md',
    '.claude/CLAUDE.md',
    'docs/claude.md',
  ])('%s は対象', (path) => {
    expect(isBashGuardedPath(path)).toBe(true);
    expect(isProtectedPath(path)).toBe(true);
  });

  // .claude ディレクトリそのもの（消す・退避すると、フックと settings.json がまとめて効かなくなる）。
  // ディレクトリは Edit / Write の対象にも CI の差分にもならないので、isProtectedPath には入れない
  // 直後の段が glob（*・?・[）なら、.claude 配下をまとめて指しうるので .claude そのものと同じに扱う
  it.each([
    '.claude',
    '.claude/',
    '/repo/.claude',
    '.CLAUDE',
    '.claude/*',
    '.claude/?ooks',
    '.claude/[h]ooks',
    '/repo/.Claude/*/a.ts',
    // bash の extglob（@(…)・!(…)・+(…)）と zsh の ^x も、配下をまとめて指しうる
    '.claude/@',
    '.claude/!',
    '.claude/+',
    '.claude/^x',
  ])('%s（ディレクトリ）は対象', (path) => {
    expect(isBashGuardedPath(path)).toBe(true);
  });

  it.each([
    '.claudex',
    'x.claude',
    '.claude.bak',
    '.claude/rulesx',
    '.claude/skillsx/a.md',
    '.claude/agentsx/a.md',
    '.claude/settings.local.json.bak',
    '.claude/settings.local.jsonx',
    '.claude/settings.json.bak',
    '.claude/settingsx.json',
    '.claude/verificationx/a',
    '.claude/hooksx/a.ts',
    'x.claude/verification/a',
    'x.claude/settings.local.json',
    'x.claude/hooks/a.ts',
    'settings.local.json',
    'verification/runs.jsonl',
    'hooks/a.ts',
    'scripts/a.ts',
    'package.json',
    // 名前の途中の glob は対象外（決定事項 5）
    '.claude/h*',
    '.claude/a?',
    'x.claude/*',
    '.claude/a@',
    '.claude/a!',
    'MYCLAUDE.md',
    'CLAUDE.md.bak',
  ])('%s は対象外', (path) => {
    expect(isBashGuardedPath(path)).toBe(false);
  });
});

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

  // macOS など大文字・小文字を区別しないファイルシステムでは、大文字・小文字だけ違うパスが同じファイルを指す
  it.each([
    'VITEST.config.ts',
    'Biome.json',
    'Mutator.Config.ts',
    'MUTATOR.accepted.json',
    'TSConfig.json',
    'Package.json',
    'PNPM-lock.yaml',
    'Next.Config.ts',
    'Vercel.json',
    '.Node-Version',
    'Mutators/a.ts',
    'SCRIPTS/a.ts',
    'Lint/a.grit',
    '.GitHub/Workflows/ci.yml',
    '.github/codeowners',
    'codeowners',
    'claude.md',
    '.CLAUDE/Settings.json',
  ])('%s（大文字・小文字だけ違う）も保護対象', (path) => {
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
