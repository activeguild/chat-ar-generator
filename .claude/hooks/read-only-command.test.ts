// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { isReadOnlyCommand } from './read-only-command.ts';

describe('isReadOnlyCommand', () => {
  describe('実際に確認が出て作業が止まったコマンドの例', () => {
    it.each([
      'cat .claude/skills/create-pr/SKILL.md',
      'git show origin/main:.claude/hooks/protected-paths.ts | head -80',
      'git grep -n -E "draft" origin/main -- .claude/skills/create-pr .claude/rules CLAUDE.md',
      `echo "== leftover"; git grep -n -E "push は全体|全体のミューテーションを完走|CI を待つあいだ|CI が通り、コードレビュー" HEAD -- . ':!docs/specs/ci-minutes-reduction.md' ; echo "== draft refs"; git grep -n -E "ドラフト|draft" HEAD -- .claude docs/specs/stacked-pr-workflow.md .github/pull_request_template.md | grep -v "create-pr/SKILL.md" ; echo "== ccr"; git grep -n "ccr/" HEAD | head; git grep -n "ccr/" origin/main | head; echo "== stack-order in create-pr"; git grep -n "stack-order" HEAD -- .claude/skills/create-pr/SKILL.md; echo "== tools"; which actionlint yamllint 2>&1; node --version`,
    ])('%s は読み取りだけ', (command) => {
      expect(isReadOnlyCommand(command)).toBe(true);
    });
  });

  describe('許可リストのコマンド', () => {
    it.each([
      'cat CLAUDE.md',
      'head -20 CLAUDE.md',
      'tail -n 5 CLAUDE.md',
      'wc -l CLAUDE.md',
      'ls -la .claude',
      'pwd',
      'echo -n x',
      'which node',
      'grep -rn ask .claude/settings.json',
      'diff CLAUDE.md README.md',
      'rg -n ask .claude',
      'rg --pre-glob "*.gz" ask .claude',
      "find .claude -name '*.md' -type f",
      'sort -nr CLAUDE.md',
      'sort --reverse CLAUDE.md',
      "sed -n '1,80p' .claude/hooks/protected-paths.ts",
      'sed -n 10p CLAUDE.md',
      "sed -n '$p' CLAUDE.md",
      "sed -n '5,$p' CLAUDE.md CLAUDE.md",
      'sed -n 1p',
      'git show HEAD:CLAUDE.md',
      'git log --oneline -5 -- CLAUDE.md',
      'git log --format=%h -- .claude',
      'git diff origin/main -- .claude',
      'git grep -n -i ask -- .claude',
      'git status --short',
      'git ls-files .claude',
      'git rev-parse HEAD',
      'git blame CLAUDE.md',
      'git cat-file -p HEAD:CLAUDE.md',
      'git --no-pager log -- CLAUDE.md',
      'git --version',
      'git --no-pager --version',
      'node --version',
      'node -v',
      'pnpm --version',
    ])('%s は読み取りだけ', (command) => {
      expect(isReadOnlyCommand(command)).toBe(true);
    });

    it.each([
      'cp CLAUDE.md /tmp/x',
      'touch CLAUDE.md',
      'rm CLAUDE.md',
      'cd .claude',
      'node .claude/hooks/x.ts',
      'node --version x',
      'node -e x',
      'pnpm verify',
      'pnpm --version x',
      'awk 1 CLAUDE.md',
      'xargs cat',
      'tee CLAUDE.md',
      'less CLAUDE.md',
      'env cat CLAUDE.md',
      'FOO=1 cat CLAUDE.md',
      '/bin/cat CLAUDE.md',
      'Cat CLAUDE.md',
      'git',
      'git add CLAUDE.md',
      'git checkout -- CLAUDE.md',
      'git apply x.patch',
      'git --no-pager',
      'git --no-pager add CLAUDE.md',
      'git --version x',
    ])('許可リストに無い・形が違うもの（%s）は読み取りとみなさない', (command) => {
      expect(isReadOnlyCommand(command)).toBe(false);
    });
  });

  describe('禁止のオプション', () => {
    it.each([
      'rg --pre sh x .claude',
      'rg --pre=sh x .claude',
      'rg --pr sh x .claude',
      'find .claude -delete',
      'find .claude -exec rm x \\;',
      'find .claude -execdir rm x',
      'find .claude -ok rm x',
      'find .claude -okdir rm x',
      'find .claude -fprint /tmp/x',
      'find .claude -fprint0 /tmp/x',
      'find .claude -fprintf /tmp/x %p',
      'find .claude -fls /tmp/x',
      'sort -o .claude/settings.json .claude/settings.json',
      'sort -uo .claude/settings.json .claude/settings.json',
      'sort --output=.claude/settings.json x',
      'sort --output .claude/settings.json x',
      'sort --out=.claude/settings.json x',
      'sort --compress-program=sh x',
      'sort --compress=sh x',
      // -T は、指定したディレクトリに一時ファイルを書く
      'sort -T .claude/hooks x',
      'sort -nT .claude/hooks x',
      'sort --temporary-directory=.claude/hooks x',
      'sort --temp=.claude/hooks x',
      "sed -n '1w .claude/x' CLAUDE.md",
      "sed -n '1e rm x' CLAUDE.md",
      'sed -n 1p -i CLAUDE.md',
      'sed -n 1p --in-place CLAUDE.md',
      'sed -i s/a/b/ CLAUDE.md',
      'sed 1p CLAUDE.md',
      'sed -n',
      "sed -n 'p' CLAUDE.md",
      "sed -n '1,p' CLAUDE.md",
      "sed -n '1,2,3p' CLAUDE.md",
      "sed -n 'x1p' CLAUDE.md",
      "sed -n '1px' CLAUDE.md",
      'git log --output=.claude/settings.json',
      'git log --output .claude/settings.json',
      'git show --out=.claude/settings.json HEAD',
      'git diff --o=x',
      'git grep -O vi x -- .claude',
      'git grep -nO vi x -- .claude',
      'git grep --open-files-in-pager=vi x -- .claude',
      'git grep --open x -- .claude',
      'rg --hostname-bin=.claude/hooks/x.sh x .claude',
      'rg --hostname-bin .claude/hooks/x.sh x .claude',
      'rg --hostname x .claude',
      // 引用符で崩しても、シェルは引用符を取り除いてから渡す
      "find .claude '-delete'",
      'find .claude -del""ete',
      "sort '-o' .claude/settings.json x",
      'git log --out""put=.claude/settings.json',
      'git grep -Ovi x -- .claude',
      'git grep --ope vi x -- .claude',
      'sed -n "$p" CLAUDE.md',
      "sed -n '/x/p' CLAUDE.md",
    ])('書き込み・外部コマンドの起動ができるオプション（%s）は読み取りとみなさない', (command) => {
      expect(isReadOnlyCommand(command)).toBe(false);
    });

    it.each([
      // 3 文字未満（-- だけ）は、禁止のオプションの省略形とみなさない
      'git log -- CLAUDE.md',
      'sort -- CLAUDE.md',
      'rg -- x .claude',
      // 禁止のオプションの先頭部分でない
      'git log --oneline -- CLAUDE.md',
      'sort --numeric-sort x',
      'sort -t, -k2 x',
      // git grep 以外の O・sort 以外の o
      'git log -O x -- CLAUDE.md',
      'grep -o x CLAUDE.md',
      'git grep -o x -- CLAUDE.md',
      // 短いオプションの位置でない o・O
      'sort x.o',
      'git grep x -- O.md',
      'find .claude -name -deletex',
    ])('禁止のオプションに当たらないもの（%s）は読み取りだけ', (command) => {
      expect(isReadOnlyCommand(command)).toBe(true);
    });
  });

  describe('つなぎ方', () => {
    it.each([
      'ls .claude && cat CLAUDE.md || pwd',
      'cat CLAUDE.md | grep x | wc -l',
      'cat CLAUDE.md; ls',
      'cat CLAUDE.md;ls',
      'cat CLAUDE.md\nls',
      'cat CLAUDE.md\n\nls\n',
      'cat CLAUDE.md;',
      'cat CLAUDE.md ;\n',
      '  cat CLAUDE.md  ',
      'cat\tCLAUDE.md',
      'git grep -E "a|b;c>d<e&f(g)" -- CLAUDE.md',
      "git grep -E 'a|b;$c`d' -- CLAUDE.md",
      'cat "CLAUDE.md"',
      "cat ''CLAUDE.md",
      'cat CLAUDE\\.md',
      'cat CLAU\\\nDE.md',
      'cat "CLAU\\"DE.md"',
      'cat "CLAU\\\nDE.md"',
      "git log ':!docs/specs/x.md'",
      'cat x#y',
      'cat CLAUDE.md|wc -l',
      // | の後ろの改行は、次の行に続く
      'cat CLAUDE.md |\n  wc -l',
      'cat CLAUDE.md &&\n\nls',
      "''cat CLAUDE.md",
      // 二重引用符の中の \ は、$ ` " \ 改行の前でだけ取り除かれる
      'sed -n "\\$p" CLAUDE.md',
      'echo "\\`"',
      'echo "\\""',
      'echo "\\\\"',
      'node "--ver\\\nsion"',
      // 引用符の外の \ は次の 1 文字をそのまま残し、\ と改行は取り除かれる
      'node --versio\\n',
      'node --ver\\\nsion',
    ])('読み取りだけをつないだもの（%s）は読み取りだけ', (command) => {
      expect(isReadOnlyCommand(command)).toBe(true);
    });

    it.each([
      'cat CLAUDE.md; rm -rf .claude',
      'cat CLAUDE.md && cp CLAUDE.md /tmp/x',
      'cat CLAUDE.md || touch x',
      'cat CLAUDE.md | tee x',
      'cat CLAUDE.md\ntouch x',
      'cat CLAUDE.md;; ls',
      'cat CLAUDE.md | | ls',
      '; cat CLAUDE.md',
      '| cat CLAUDE.md',
      '&& cat CLAUDE.md',
      'cat CLAUDE.md && && ls',
      // 末尾の | ・ && ・ || の後ろも空のコマンド
      'cat CLAUDE.md |',
      'cat CLAUDE.md && ',
      'cat CLAUDE.md ||\n',
      'cat CLAUDE.md | ; ls',
      'cat CLAUDE.md &',
      'cat CLAUDE.md & ls',
      '',
      '   ',
      '\n',
      "cat 'CLAUDE.md",
      'cat "CLAUDE.md',
      'cat CLAUDE.md\\',
      'cat "CLAUDE.md\\',
      // \ が残る（i の前の \ は取り除かれない）
      'node "--vers\\ion"',
      'node "--version\\',
      // 空の引用符も 1 つの引数
      'node --version ""',
      "node --version ''",
      // \ を付けた 1 文字だけの語も 1 つの引数
      'sed -n 1p \\-',
      'cat CLAUDE.md # comment',
      'cat a(',
      'cat a)',
      'cat a{',
      'cat a}',
    ])('読み取りでないもの・形が崩れたもの（%s）を含むときは読み取りとみなさない', (command) => {
      expect(isReadOnlyCommand(command)).toBe(false);
    });
  });

  describe('リダイレクト・展開', () => {
    it.each([
      'which x 2>&1',
      'which x 2>&1 | head',
      'echo x >&2',
      'echo x 1>&2',
      'grep -rn ask .claude 2>/dev/null',
      'grep -rn ask .claude 2> /dev/null',
      'cat CLAUDE.md >/dev/null',
      'cat CLAUDE.md >> /dev/null',
      'cat CLAUDE.md 12>&1',
      'cat x>/dev/null',
      'node --version 2>&1',
      'node --version 2>/dev/null',
      'node --version 12>&1',
      // >& の後ろに空白を置いても、bash は fd の付け替えとして読む
      'node --version >& 2',
      '2>/dev/null cat CLAUDE.md',
      'node --version 2>&1>/dev/null',
      'node --version 2>&1;ls',
    ])('ファイルを書かないリダイレクト（%s）は読み取りだけ', (command) => {
      expect(isReadOnlyCommand(command)).toBe(true);
    });

    it.each([
      'cat CLAUDE.md > /tmp/x',
      'cat CLAUDE.md >/tmp/x',
      'echo x >> CLAUDE.md',
      'cat CLAUDE.md >| /tmp/x',
      'cat CLAUDE.md &> /tmp/x',
      'cat CLAUDE.md >& /tmp/x',
      'cat CLAUDE.md >&',
      'cat CLAUDE.md >&-',
      'cat CLAUDE.md > /dev/nullx',
      'cat CLAUDE.md > /dev/null/x',
      'cat CLAUDE.md > "/dev/null"',
      'cat CLAUDE.md >',
      'cat x2>/tmp/y',
      // 引用符つきの 2 や、数字だけでない語は fd ではなく引数（node は --version の後ろに引数があると読み取りでない）
      "node --version '2'>&1",
      'node --version x2>&1',
      'node --version 2 >&1',
      'node --version 1x>&1',
      'node --version \\2>&1',
      'node --version "2">&1',
      // >& の後ろが数字だけでなければ、その名前のファイルへ書き込む
      'cat CLAUDE.md >&1foo',
      'cat CLAUDE.md >&1"x"',
      // 引用符を続けると、行き先の名前が /dev/null で終わらない
      "cat CLAUDE.md >/dev/null'x'",
      'cat CLAUDE.md >/dev/null"x"',
      'cat CLAUDE.md >/dev/null\\x',
      'cat CLAUDE.md >/dev/null$x',
      // bash の語の区切りは空白・タブ・改行だけ。NBSP・\f・\v・\r は名前の一部になる
      'cat CLAUDE.md >&1\u00a0foo',
      'cat CLAUDE.md >/dev/null\u00a0x',
      'cat CLAUDE.md >&2\fx',
      'cat CLAUDE.md >/dev/null\vx',
      'cat CLAUDE.md >/dev/null\rx',
      'cat CLAUDE.md >/dev/null\u3000x',
      // 引用符の読み方を誤ると、本物の > を見落とす
      "cat \\' > CLAUDE.md \\'",
      `echo '"' > CLAUDE.md '"'`,
      `echo "'" > CLAUDE.md "'"`,
      'echo "a\\\\" > CLAUDE.md "b"',
      'cat < CLAUDE.md',
      'cat <<EOF',
      'cat <(ls)',
      'cat $(echo CLAUDE.md)',
      'cat `echo CLAUDE.md`',
      'cat "$F" CLAUDE.md',
      'cat "`ls`"',
      'cat $F',
      "cat $'CLAUDE.md'",
      'git log {--output=x,y}',
      'cat {a,b}',
      '(cat CLAUDE.md)',
      'cat CLAUDE.md # > x',
      '#cat',
    ])('ファイルを書く・確かめられない形（%s）は読み取りとみなさない', (command) => {
      expect(isReadOnlyCommand(command)).toBe(false);
    });
  });

  describe('git の大域オプション', () => {
    it.each([
      'git -c core.pager=sh log -- CLAUDE.md',
      'git -C .claude log',
      'git --git-dir=x log',
      'git --work-tree=x log',
      'git --exec-path=x log',
      'git --no-pager -c x=y log',
      'git --no-pager --no-pager log',
    ])('%s は読み取りとみなさない', (command) => {
      expect(isReadOnlyCommand(command)).toBe(false);
    });
  });

  it('長いコマンドも 1 秒未満で判定する', () => {
    const command = `cat ${'a'.repeat(200_000)} ${"'b'".repeat(50_000)}; ${'cat x | '.repeat(20_000)}cat y`;
    const started = performance.now();
    expect(isReadOnlyCommand(command)).toBe(true);
    expect(performance.now() - started).toBeLessThan(1000);
  });
});
