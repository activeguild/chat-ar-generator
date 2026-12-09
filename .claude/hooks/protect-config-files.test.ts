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
      // シェル・ファイルシステムが同じファイルとして扱う書き方
      '/repo/.claude//settings.json',
      '/repo/.claude/./settings.json',
      '/repo/.claude/rules/../settings.json',
      '/repo/src/a/b/../../../biome.json',
      '/repo/.Claude/Hooks/a.ts',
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
      '/repo/scripts/../src/a.ts',
      '/repo/.claude/hooks/../../src/a.ts',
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

  // 保護対象への Bash の書き込みは、CI の protected-files（PR のラベル）で人が承認する。
  // コミット前から効くもの（isBashGuardedPath）だけは、Bash でも確認を挟む
  describe('Bash', () => {
    const bash = (command: unknown) => JSON.stringify({ tool_input: { command } });

    // このブロックの「確認を挟まない」ケースは、読み取りだけのコマンド（cat・ls など）にすると
    // 「Bash の読み取りだけのコマンド」の判定で必ず通り、パスの判定を確かめなくなる。書き込むコマンド（cp）で書く

    it.each([
      "sed -i 's/a/b/' biome.json",
      'echo x > scripts/check.ts',
      'node scripts/rewrite.ts',
      'git add scripts/check-protected-changes.ts package.json',
      'cp x .claude/verificationx',
      'cp x .claude/settings.local.json.bak',
      'cp x x.claude/hooks/a.ts',
      "cp 'a b' x",
      'pnpm verify',
      '',
      // .. で保護対象の外に出る（.. の直前が 1 文字だけでも、名前の一部でもない）
      'cp x .claude/hooks/../../src/a.md',
      'cp x .claude/hooksy/..hooks/a.ts',
      'cp x .claudex',
      'cp x x.claude',
    ])('コミット前から効く保護対象を含まないコマンド（%s）は確認を挟まない', (command) => {
      expect(isProtected(bash(command))).toBe(false);
    });

    it.each([
      'echo x >> .claude/verification/runs.jsonl',
      'rm -rf .claude/verification',
      'cp .claude/verification/runs.jsonl /tmp/x',
      'git add .claude/hooks/protect-config-files.ts',
      'cat > .claude/hooks/require-verification.ts',
      'node -e "import(\'./.claude/hooks/verification-record.ts\')"',
      'git checkout -- .claude/settings.json',
      'cp /tmp/x "$PWD/.claude/settings.local.json"',
      // 区切り文字の直後にパスを置く（区切りから外すと 1 語につながり、検出できなくなる）
      'cp x .claude/settings.local.json',
      'cp\t.claude/settings.local.json',
      'cp\n.claude/settings.local.json',
      'x;.claude/settings.local.json',
      'x&.claude/settings.local.json',
      'x|.claude/settings.local.json',
      'x<.claude/settings.local.json',
      'x>.claude/settings.local.json',
      'x(.claude/settings.local.json',
      'x).claude/settings.local.json',
      'x`.claude/settings.local.json',
      'A=.claude/settings.local.json',
      'x,.claude/settings.local.json',
      'x:.claude/settings.local.json',
      'x{.claude/settings.local.json',
      'x}.claude/settings.local.json',
      // シェルが同じファイルとして解釈する書き方
      "echo {} > .claude/'settings.local.json'",
      'echo {} > ".claude/settings.local.json"',
      'echo {} > .claude/settings\\.local.json',
      'echo x >> .claude//verification/runs.jsonl',
      'echo x >> ./.claude/./verification/runs.jsonl',
      'echo x >> .claude/.//./verification/runs.jsonl',
      // 大文字・小文字を区別しないファイルシステムでは同じファイル
      'echo {} > .claude/SETTINGS.local.json',
      'echo x > .CLAUDE/hooks/a.ts',
      // 行継続（\ と改行）でパスを分けても、シェルは 1 つのパスとして扱う
      'echo {} > .claude/sett\\\nings.json',
      // $'…' と $"…" も、シェルは引用符として取り除く
      "echo {} > .claude/$'settings.json'",
      'echo {} > .claude/$"settings.local.json"',
      // .. を挟んでも同じファイル
      'echo {} > .claude/rules/../settings.json',
      'echo x > .claude/agents/../hooks/a.ts',
      'echo x > .claude/a/b/../../hooks/a.ts',
      'cd .claude/rules/..',
      // .claude ディレクトリそのものを消す・退避する・そこへ移る
      'rm -rf .claude',
      'mv .claude /tmp/x',
      'cd .claude/ && ls',
      // 末尾の /. も、そのディレクトリ自身
      'cd .claude/.',
      'cp -r /tmp/x/. .claude/.',
      'mv .claude/rules/../. /tmp',
      // $'…' の中のエスケープは、シェルが文字に戻す
      "echo {} > .claude/$'\\x73'ettings.json",
      "echo {} > .claude/$'\\163'ettings.local.json",
      "echo {} > .claude/$'\\u0073'ettings.json",
      "echo {} > .claude/$'\\U00000073'ettings.json",
      "echo {} > .claude/$'\\s'ettings.json",
      "echo x > .claude/$'h\\x6f\\x6f'ks/a.ts",
      // skills・agents・rules も、書き換えた時点で次の呼び出しから効く
      'cp .claude/rules/security.md /tmp/x',
      'echo x > .claude/skills/verify-completion/SKILL.md',
      'echo x > .claude/agents/qa-runner.md',
      // CLAUDE.md も、書き換えた時点で次の呼び出しから効く
      "echo 'x' >> CLAUDE.md",
      'sed -i s/a/b/ .claude/CLAUDE.md',
    ])('コミット前から効く保護対象のパスを含むコマンド（%s）は確認を挟む', (command) => {
      expect(isProtected(bash(command))).toBe(true);
    });

    it('command が文字列でなければ通す', () => {
      expect(isProtected(bash(['rm .claude/settings.local.json']))).toBe(false);
    });

    // コードポイントの上限（0x10FFFF）を超える値は文字に戻せない。例外でフックが止まらず、ほかの判定は続ける
    it.each(["echo $'\\U0010FFFF'", "echo $'\\U00110000'", "echo $'\\UFFFFFFFF'"])(
      '文字に戻せない値も含むコマンド（%s）は、例外を投げずに確認なしで通す',
      (command) => {
        expect(isProtected(bash(command))).toBe(false);
      },
    );

    it("文字に戻せない値の後ろにある保護対象のパスも検出する（$'\\U00110000'; rm -rf .claude）", () => {
      expect(isProtected(bash("echo $'\\U00110000'; rm -rf .claude"))).toBe(true);
    });

    // フックの timeout は 5 秒。base64 の塊のような、区切りの無い長いトークンで時間切れにならない
    it.each([
      `echo ${'A'.repeat(200_000)} ; rm -rf .claude`,
      `cp ${'a/../'.repeat(40_000)}.claude/settings.json /tmp/x`,
    ])('長いトークンを含むコマンドも 1 秒未満で判定する（%#）', (command) => {
      const started = performance.now();
      expect(isProtected(bash(command))).toBe(true);
      expect(performance.now() - started).toBeLessThan(1000);
    });

    it.each(['cd .claude/..', 'cp x ../src/a.ts'])(
      '.. で .claude の外に出るコマンド（%s）は確認を挟まない',
      (command) => {
        expect(isProtected(bash(command))).toBe(false);
      },
    );

    it.each([
      'echo x > .claude/hooks/..x/a.ts',
      'echo x > .claude/hooks/.x',
      'cp ../.claude/settings.json /tmp/x',
    ])('. や .. で始まる名前・先頭の ..（%s）は、保護対象の中として確認を挟む', (command) => {
      expect(isProtected(bash(command))).toBe(true);
    });

    it.each([
      'rm -rf .claude/*',
      'mv .claude/* /tmp/x',
      'rm -rf .claude/?ooks',
      'rm -rf .claude/[h]ooks',
      'rm -rf .claude/*/a.ts',
      'rm -rf .claude/!(x)',
      'rm -rf .claude/@(hooks|rules)',
      'rm -rf .claude/+(h)ooks',
      'rm -rf .claude/^x',
    ])(
      '.claude/ の直後の段が glob のコマンド（%s）は、.claude そのものとして確認を挟む',
      (command) => {
        expect(isProtected(bash(command))).toBe(true);
      },
    );

    it.each([
      'curl -o.claude/settings.json http://example.com',
      'git -C.claude status',
      'tar -xf a.tar -C.claude/hooks',
      'sort -o.CLAUDE/rules/a.md a',
    ])('短いオプションの直後に続けたパス（%s）も確認を挟む', (command) => {
      expect(isProtected(bash(command))).toBe(true);
    });

    it.each([
      'cp x foo/-x.claude/settings.json',
      'cp x --.claude/settings.json',
      'cp x -1.claude/settings.json',
      'cp x -ox.claude/settings.json',
    ])('短いオプション（- と英字 1 文字）でないもの（%s）は外さない', (command) => {
      expect(isProtected(bash(command))).toBe(false);
    });
  });

  // 読み取りだけのコマンドは、コミット前から効く保護対象のパスを含んでも確認を挟まない（仕様書の R6）
  describe('Bash の読み取りだけのコマンド', () => {
    const bash = (command: string) => JSON.stringify({ tool_input: { command } });

    it.each([
      'cat .claude/skills/create-pr/SKILL.md',
      'git show origin/main:.claude/hooks/protected-paths.ts | head -80',
      'git grep -n -E "draft" origin/main -- .claude/skills/create-pr .claude/rules CLAUDE.md',
      'ls .claude && cat CLAUDE.md || pwd',
      "sed -n '1,80p' .claude/hooks/protected-paths.ts",
      'grep -rn ask .claude/settings.json 2>/dev/null',
      "find .claude -name '*.md'",
      'git --no-pager log --oneline -- .claude/hooks',
      'which x 2>&1; cat .claude/rules/security.md',
    ])('%s は確認を挟まない', (command) => {
      expect(isProtected(bash(command))).toBe(false);
    });

    it.each([
      'cat CLAUDE.md > /tmp/x',
      'echo x >> CLAUDE.md',
      'cat .claude/settings.json | tee .claude/settings.json',
      "sed -n '1w .claude/x' CLAUDE.md",
      'find .claude -delete',
      'sort -o .claude/settings.json .claude/settings.json',
      'git log --output=.claude/settings.json',
      'git log --out=.claude/settings.json',
      'git grep -O vi x -- .claude',
      'rg --pre sh x .claude',
      'cp CLAUDE.md /tmp/x',
      'cat $(echo CLAUDE.md)',
      'cat "$F" CLAUDE.md',
      'FOO=1 cat CLAUDE.md',
      'cat CLAUDE.md &',
      'cat CLAUDE.md; rm -rf .claude',
      'git -c core.pager=sh log -- CLAUDE.md',
      'git -C .claude log',
      'cat < CLAUDE.md',
      'node .claude/hooks/x.ts',
    ])('書き込む・確かめられないコマンド（%s）は確認を挟む', (command) => {
      expect(isProtected(bash(command))).toBe(true);
    });

    it('コミット前から効く保護対象を含まなければ、読み取りかどうかに関係なく確認を挟まない', () => {
      expect(isProtected(bash('cp src/a.ts src/b.ts'))).toBe(false);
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

    it('Bash でコミット前から効く保護対象に触れるときは ask を出す', async () => {
      const stdout = vi.spyOn(process.stdout, 'write').mockReturnValue(true);

      await load(
        JSON.stringify({ tool_input: { command: 'echo {} > .claude/settings.local.json' } }),
      );

      expect(
        JSON.parse(String(stdout.mock.calls[0]?.[0])).hookSpecificOutput.permissionDecision,
      ).toBe('ask');
    });

    it('Bash でそれ以外の保護対象に触れるときは何も出さない', async () => {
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
