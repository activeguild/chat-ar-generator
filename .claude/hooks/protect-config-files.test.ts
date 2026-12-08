// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

import { bashTouchesProtected, isProtected } from './protect-config-files.ts';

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

  describe('Bash 経由の変更', () => {
    const bash = (command: unknown) => JSON.stringify({ tool_input: { command } });

    it.each([
      "sed -i 's/a/b/' biome.json",
      "sed -i.bak 's/a/b/' package.json",
      "sed --in-place 's/a/b/' tsconfig.json",
      'cat > biome.json',
      'cat x >> vitest.config.ts',
      'echo {} 1> package.json',
      'echo x>mutator.config.ts',
      'echo x > scripts/check.ts',
      'cat\\\nbiome.json',
      'sed -n\\\ni s/a/b/ biome.json',
      'FOO=1 cat biome.json',
      'A=biome.json',
      'sed -ni s/a/b/ biome.json',
      'sed --in-place=.bak s/a/b/ biome.json',
      'sed --in s/a/b/ scripts/x.ts',
      'sed --i s/a/b/ package.json',
      'cp a\\\nbiome.json',
      'cat a | tee mutator.accepted.json',
      'tee scripts/a.ts < a',
      'cp /tmp/x biome.json',
      'mv /tmp/x scripts/a.ts',
      'rm .claude/hooks/require-verification.ts',
      'rm -rf .github/workflows',
      'git checkout main -- package.json',
      'git restore biome.json',
      "python3 -c \"open('package.json','w').write('{}')\"",
      "node -e \"require('fs').writeFileSync('biome.json','{}')\"",
      'node scripts/rewrite.ts',
      'python3 scripts/rewrite.py',
      'echo ok && sed -i s/a/b/ lint/x.grit',
      'ls; rm lint/x.grit',
      'FOO=1 cp a scripts/x.ts',
      'cat biome.json > out.txt; cp a mutators/x.ts',
      'cat a\\\nb > scripts/x.ts',
      'sed -i s/a/b/ "$PWD/.claude/settings.json"',
      'echo x >> .claude/verification/runs.jsonl',
    ])('保護対象を書き換える（%s）は確認を挟む', (command) => {
      expect(bashTouchesProtected(command)).toBe(true);
      expect(isProtected(bash(command))).toBe(true);
    });

    it.each([
      'cat biome.json',
      'cat package.json | head -5',
      'ls scripts/',
      'grep -rn foo scripts/ lint/',
      'rg foo .claude/hooks',
      'head -n 3 tsconfig.json && tail -n 3 package.json',
      'wc -l scripts/a.ts',
      'diff biome.json /tmp/x',
      'stat .claude/settings.json',
      'git diff origin/main -- package.json',
      'git log --oneline -- scripts/',
      'git show HEAD:biome.json',
      'git status',
      'git ls-files scripts',
      'sed -n 1,5p biome.json',
      'sed -e s/a/b/ package.json',
      'cat biome.json 2>&1',
      'cat biome.json 2>/dev/null',
      'cat biome.json > /dev/null',
      'file biome.json',
      'less biome.json',
      'test -f biome.json',
      '[ -f biome.json ]',
      'git show HEAD -- biome.json',
      'git status -- biome.json',
      'git blame biome.json',
      'git ls-files biome.json',
      'git check-ignore biome.json',
      'sed -n s/a-i/b/p biome.json',
      'cat biome.json;',
      'cat biome.json >/dev/null',
      'cat biome.json < /dev/null',
      'echo biome.json',
      '',
      'pnpm test',
      'pnpm lint:fix',
      'sed -i s/a/b/ src/app/page.tsx',
      'cp a src/x.ts',
      'echo x > src/a.ts',
      'rm -rf .next',
      'node -e "1"',
    ])('読み取り専用、または保護対象に触れない（%s）なら通す', (command) => {
      expect(bashTouchesProtected(command)).toBe(false);
    });

    it('command が文字列でなければ通す', () => {
      expect(isProtected(bash(['sed -i x biome.json']))).toBe(false);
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

    it('Bash で保護対象を書き換えるときも ask を出す', async () => {
      const stdout = vi.spyOn(process.stdout, 'write').mockReturnValue(true);

      await load(JSON.stringify({ tool_input: { command: 'sed -i s/a/b/ biome.json' } }));

      expect(
        JSON.parse(String(stdout.mock.calls[0]?.[0])).hookSpecificOutput.permissionDecision,
      ).toBe('ask');
    });

    it('保護対象でなければ何も出さない', async () => {
      const stdout = vi.spyOn(process.stdout, 'write').mockReturnValue(true);

      await load(input('/repo/src/app/page.tsx'));

      expect(stdout).not.toHaveBeenCalled();
    });
  });
});
