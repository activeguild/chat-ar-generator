// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

import { isProtected } from './protect-config-files.ts';

vi.mock('node:fs');

const input = (filePath: unknown) => JSON.stringify({ tool_input: { file_path: filePath } });

async function load(stdin = '{}') {
  vi.resetModules();
  vi.mocked(readFileSync).mockReturnValue(stdin);
  return import('./protect-config-files.ts');
}

describe('protect-config-files', () => {
  describe('isProtected', () => {
    it.each([
      'vitest.config.ts',
      '/repo/vitest.config.ts',
      '/repo/biome.json',
      '/repo/mutator.config.ts',
      '/repo/mutator.accepted.json',
      '/repo/tsconfig.json',
      '/repo/package.json',
      '/repo/next.config.ts',
      '/repo/vercel.json',
      '/repo/mutators/react-hook-deps.ts',
      'mutators/x.ts',
      '/repo/scripts/check-design-tokens.ts',
      'scripts/x.ts',
      '/repo/lint/no-new-function.grit',
      'lint/x.grit',
      '/repo/.github/workflows/ci.yml',
      '.github/workflows/deploy.yml',
      '/repo/.claude/settings.json',
      '.claude/settings.json',
      '/repo/.claude/hooks/protect-config-files.ts',
      '/repo/.claude/hooks/protected-paths.ts',
      '/repo/.claude/rules/testing.md',
      '/repo/.claude/agents/qa-runner.md',
      '/repo/.claude/skills/verify-completion/SKILL.md',
      '/repo/.claude/verification/runs.jsonl',
      '/repo/.claude/settings.local.json',
      '/repo/.github/CODEOWNERS',
      '/repo/CODEOWNERS',
      '/repo/.github/dependabot.yml',
      '/repo/pnpm-lock.yaml',
      '/repo/.node-version',
    ])('%s は確認を挟む', (filePath) => {
      expect(isProtected(input(filePath))).toBe(true);
    });

    it.each([
      '/repo/src/app/page.tsx',
      '/repo/src/app/api/health/route.ts',
      '/repo/README.md',
      '/repo/.claude/settings.json.bak',
      '/repo/.github/pull_request_template.md',
      '/repo/my-vitest.config.ts',
      '/repo/vitest.config.ts.md',
      '/repo/xbiome.json',
      '/repo/biome.jsonc',
      '/repo/old-mutator.config.ts',
      '/repo/mutator.config.ts.bak',
      '/repo/x-mutator.accepted.json',
      '/repo/mutator.accepted.json5',
      '/repo/my-tsconfig.json',
      '/repo/tsconfig.json.bak',
      '/repo/my-package.json',
      '/repo/package.json5',
      '/repo/my-next.config.ts',
      '/repo/next.config.ts.bak',
      '/repo/xvercel.json',
      '/repo/vercel.json.bak',
      '/repo/.vercel/project.json',
      '/repo/src/automutators/x.ts',
      '/repo/src/myscripts/x.ts',
      '/repo/src/eslint/x.ts',
      '/repo/x.github/workflows/ci.yml',
      '/repo/x.claude/settings.json',
      '/repo/x.claude/hooks/a.ts',
      '/repo/x.claude/verification/a',
      '/repo/my-pnpm-lock.yaml',
      '/repo/.node-versions',
      '/repo/docs/CODEOWNERS.md',
    ])('%s は確認なしで通す', (filePath) => {
      expect(isProtected(input(filePath))).toBe(false);
    });

    it('NotebookEdit は notebook_path を見る', () => {
      const notebook = (path: string) => JSON.stringify({ tool_input: { notebook_path: path } });
      expect(isProtected(notebook('/repo/scripts/n.ipynb'))).toBe(true);
      expect(isProtected(notebook('/repo/src/n.ipynb'))).toBe(false);
    });

    it.each([
      ['JSON でない', 'not json'],
      ['null', 'null'],
      ['tool_input が無い', '{}'],
      ['file_path が無い', '{"tool_input":{}}'],
      ['file_path が文字列でない', input(['biome.json'])],
    ])('入力が想定外（%s）なら通す', (_name, stdin) => {
      expect(isProtected(stdin)).toBe(false);
    });
  });

  // 保護対象への Bash の書き込みは、CI の protected-files（PR のラベル）で人が承認する
  describe('Bash', () => {
    const bash = (command: unknown) => JSON.stringify({ tool_input: { command } });

    it.each([
      "sed -i 's/a/b/' biome.json",
      'echo x > scripts/check.ts',
      'node scripts/rewrite.ts',
      'git add .claude/hooks/protect-config-files.ts',
      'cat .claude/settings.json',
      'ls .claude/verificationx',
      'cat .claude/settings.local.json.bak',
      'pnpm verify',
      '',
    ])('CI で承認できる保護対象や、保護対象でないコマンド（%s）は確認を挟まない', (command) => {
      expect(isProtected(bash(command))).toBe(false);
    });

    it.each([
      'echo x >> .claude/verification/runs.jsonl',
      'rm -rf .claude/verification',
      "echo '{}' > .claude/settings.local.json",
      'cat a|tee .claude/settings.local.json',
      'cp a "$PWD/.claude/settings.local.json"',
      "node -e \"require('fs').writeFileSync('.claude/settings.local.json','{}')\"",
      'cat .claude/verification/runs.jsonl',
      'A=.claude/settings.local.json',
      'x;cat .claude/settings.local.json',
      'x&cat .claude/settings.local.json',
      'x<.claude/settings.local.json',
      '(cat .claude/settings.local.json)',
      'echo `cat .claude/settings.local.json`',
      'f(a,.claude/settings.local.json)',
      'echo\t.claude/settings.local.json',
      'docker run -v .claude/settings.local.json:/x img',
      'cp a {.claude/settings.local.json}',
    ])('CI で承認できない保護対象のパスを含むコマンド（%s）は確認を挟む', (command) => {
      expect(isProtected(bash(command))).toBe(true);
    });

    it('command が文字列でなければ通す', () => {
      expect(isProtected(bash(['rm .claude/settings.local.json']))).toBe(false);
    });
  });

  describe('フックとしての実行', () => {
    it('保護対象なら permissionDecision: ask を stdout に出す', async () => {
      const stdout = vi.spyOn(process.stdout, 'write').mockReturnValue(true);

      const { ASK_REASON } = await load(input('/repo/biome.json'));

      expect(readFileSync).toHaveBeenCalledWith(0, 'utf8');
      expect(stdout).toHaveBeenCalledTimes(1);
      expect(JSON.parse(String(stdout.mock.calls[0]?.[0]))).toEqual({
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: 'ask',
          permissionDecisionReason: ASK_REASON,
        },
      });
      expect(ASK_REASON).toContain('品質ゲートの設定ファイル');
    });

    it('Bash で CI に載らない保護対象に触れるときは ask を出す', async () => {
      const stdout = vi.spyOn(process.stdout, 'write').mockReturnValue(true);

      await load(
        JSON.stringify({ tool_input: { command: 'echo {} > .claude/settings.local.json' } }),
      );

      expect(
        JSON.parse(String(stdout.mock.calls[0]?.[0])).hookSpecificOutput.permissionDecision,
      ).toBe('ask');
    });

    it('Bash で CI に載る保護対象に触れるときは何も出さない', async () => {
      const stdout = vi.spyOn(process.stdout, 'write').mockReturnValue(true);

      await load(JSON.stringify({ tool_input: { command: 'sed -i s/a/b/ biome.json' } }));

      expect(stdout).not.toHaveBeenCalled();
    });

    it('保護対象でなければ何も出さない', async () => {
      const stdout = vi.spyOn(process.stdout, 'write').mockReturnValue(true);

      await load(input('/repo/src/app/page.tsx'));

      expect(stdout).not.toHaveBeenCalled();
    });
  });
});
