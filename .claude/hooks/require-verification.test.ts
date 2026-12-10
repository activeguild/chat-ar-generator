// @vitest-environment node
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  invokedScripts,
  missingChecks as missingChecksIn,
  requiredChecks,
  stopDecision,
} from './require-verification.ts';

vi.mock('node:fs');

const ALL_CHECKS = ['pnpm lint', 'pnpm typecheck', 'pnpm test:coverage'];
const PROJECT = '/repo';

const toolUse = (name: string, input: Record<string, unknown>) =>
  JSON.stringify({
    type: 'assistant',
    message: { role: 'assistant', content: [{ type: 'tool_use', name, input }] },
  });
const edit = (filePath: string, name = 'Edit') => toolUse(name, { file_path: filePath });
const bash = (command: string) => toolUse('Bash', { command });
const transcript = (...lines: string[]) => lines.join('\n');
const missingChecks = (text: string) => missingChecksIn(text, PROJECT);

describe('require-verification', () => {
  describe('invokedScripts', () => {
    it.each([
      ['ls', []],
      ['pnpm check src', []],
      ['echo "pnpm lint"', []],
      [
        'pnpm lint && pnpm run typecheck; pnpm test:coverage 2>&1 | tail',
        ['lint', 'typecheck', 'test:coverage'],
      ],
    ])('%s → %j', (command, expected) => {
      expect(invokedScripts(command)).toEqual(expected);
    });
  });

  describe('requiredChecks', () => {
    const use = (name: unknown, input: Record<string, unknown>) => ({ name, input });

    it.each([
      ['編集のツールでない', use('Read', { file_path: 'src/a.ts' })],
      ['ツール名が文字列でない', use(1, { file_path: 'src/a.ts' })],
      ['編集先が無い', use('Edit', {})],
      ['プロジェクトの外', use('Edit', { file_path: '/tmp/a.ts' })],
      ['仕様書以外の Markdown', use('Edit', { file_path: 'docs/a.md' })],
    ])('%s ときは何も求めない', (_, toolUse) => {
      expect(requiredChecks(toolUse, PROJECT)).toEqual([]);
    });

    it('コードの編集には 3 つ、仕様書の編集には lint を求める', () => {
      expect(requiredChecks(use('Write', { file_path: 'src/a.ts' }), PROJECT)).toEqual([
        'lint',
        'typecheck',
        'test:coverage',
      ]);
      expect(requiredChecks(use('Write', { file_path: 'docs/specs/a.md' }), PROJECT)).toEqual([
        'lint',
      ]);
    });
  });

  describe('missingChecks', () => {
    it('コードを編集していなければ何も求めない', () => {
      expect(missingChecks(transcript(bash('ls'), edit('docs/a.md')))).toEqual([]);
    });

    it('空の transcript では何も求めない', () => {
      expect(missingChecks('')).toEqual([]);
    });

    it.each(['Edit', 'Write', 'MultiEdit'])(
      '%s でコードを編集して検証していなければ 3 つとも求める',
      (name) => {
        expect(missingChecks(edit('/repo/src/a.ts', name))).toEqual(ALL_CHECKS);
      },
    );

    it('NotebookEdit は notebook_path で編集先を見る', () => {
      expect(missingChecks(toolUse('NotebookEdit', { notebook_path: '/repo/a.ipynb' }))).toEqual(
        ALL_CHECKS,
      );
    });

    it.each([
      'src/a.tsx',
      '.claude/settings.json',
      'public/robots.txt',
      'README.mdx',
      'md',
      '/repo/src/a.ts',
      '..foo.ts',
      '/repo/..env.ts',
    ])('プロジェクトの中の Markdown 以外（%s）は編集として数える', (filePath) => {
      expect(missingChecks(edit(filePath))).toEqual(ALL_CHECKS);
    });

    it.each([
      'docs/specs/a.md',
      '/repo/docs/specs/sub/b.MD',
      'docs/specs/c.markdown',
      'docs/learnings/2026-11-22-a.md',
      '/repo/docs/learnings/sub/b.md',
    ])('lint が形を検査する Markdown（%s）の編集には pnpm lint だけを求める', (filePath) => {
      expect(missingChecks(edit(filePath))).toEqual(['pnpm lint']);
    });

    it.each(['pnpm lint', 'pnpm check'])(
      '仕様書・学びの編集の後に %s を実行すれば何も求めない',
      (command) => {
        expect(missingChecks(transcript(edit('docs/specs/a.md'), bash(command)))).toEqual([]);
        expect(
          missingChecks(transcript(edit('docs/learnings/2026-11-22-a.md'), bash(command))),
        ).toEqual([]);
      },
    );

    it('コードを編集した後に仕様書を編集したら、lint は仕様書の後、残りはコードの後で判定する', () => {
      expect(
        missingChecks(
          transcript(
            edit('src/a.ts'),
            bash('pnpm typecheck'),
            edit('docs/specs/a.md'),
            bash('pnpm lint'),
          ),
        ),
      ).toEqual(['pnpm test:coverage']);
    });

    it('検証の後に仕様書を編集したら、pnpm lint だけを求め直す', () => {
      expect(
        missingChecks(transcript(edit('src/a.ts'), bash('pnpm check'), edit('docs/specs/a.md'))),
      ).toEqual(['pnpm lint']);
    });

    it.each([
      'docs/specs.md',
      'docs/specsx/a.md',
      'other/docs/specs/a.md',
      '/tmp/docs/specs/a.md',
      'docs/learnings.md',
      'docs/learningsx/a.md',
      'other/docs/learnings/a.md',
    ])('仕様書・学びの場所の外（%s）の Markdown は数えない', (filePath) => {
      expect(missingChecks(edit(filePath))).toEqual([]);
    });

    it.each([
      'docs/a.md',
      'CLAUDE.MD',
      '.claude/skills/x/SKILL.md',
      'docs/a.markdown',
      'B.MARKDOWN',
    ])('Markdown（%s）の編集は数えない', (filePath) => {
      expect(missingChecks(edit(filePath))).toEqual([]);
    });

    it.each([
      '/tmp/scratch/a.ts',
      '/repository/src/a.ts',
      '/repo',
      '../other/a.ts',
      '..',
      '/repo/..',
    ])('プロジェクトの外（%s）の編集は数えない', (filePath) => {
      expect(missingChecks(edit(filePath))).toEqual([]);
    });

    it('file_path が文字列でない編集は数えない', () => {
      expect(missingChecks(toolUse('Edit', { file_path: 1 }))).toEqual([]);
    });

    it('編集の後に 3 つとも実行していれば何も求めない', () => {
      expect(
        missingChecks(
          transcript(
            edit('src/a.ts'),
            bash('pnpm lint'),
            bash('pnpm typecheck 2>&1 | tail'),
            bash('pnpm test:coverage'),
          ),
        ),
      ).toEqual([]);
    });

    it('1 つのコマンドにまとめて実行してもよい', () => {
      expect(
        missingChecks(
          transcript(edit('src/a.ts'), bash('pnpm lint; pnpm typecheck && pnpm test:coverage')),
        ),
      ).toEqual([]);
    });

    it.each(['pnpm check', 'pnpm run check', 'cd /repo && pnpm check 2>&1 | tail -20'])(
      '%s は 3 つとも実行したものとして扱う',
      (command) => {
        expect(missingChecks(transcript(edit('src/a.ts'), bash(command)))).toEqual([]);
      },
    );

    it.each([
      'pnpm  check',
      'pnpm run  check',
      'pnpm  lint && pnpm  typecheck && pnpm  test:coverage',
      'pnpm run  lint && pnpm run  typecheck && pnpm run  test:coverage',
    ])('空白が続いても数える（%s）', (command) => {
      expect(missingChecks(transcript(edit('src/a.ts'), bash(command)))).toEqual([]);
    });

    // サブエージェントの操作を transcript に書く版がある。別の作業の編集・検証を、メインの作業のものとして数えない
    it('サブエージェントの行（isSidechain: true）の編集・検証は数えない', () => {
      const sidechain = (line: string) =>
        JSON.stringify({ ...JSON.parse(line), isSidechain: true });

      expect(missingChecks(sidechain(edit('src/a.ts')))).toEqual([]);
      expect(missingChecks(transcript(edit('src/a.ts'), sidechain(bash('pnpm check'))))).toEqual(
        ALL_CHECKS,
      );
      expect(
        missingChecks(
          transcript(
            edit('src/a.ts'),
            JSON.stringify({ ...JSON.parse(bash('pnpm check')), isSidechain: false }),
          ),
        ),
      ).toEqual([]);
    });

    it('null のブロックがあっても、同じメッセージの他の tool_use は読む', () => {
      const line = JSON.stringify({
        message: {
          content: [null, { type: 'tool_use', name: 'Edit', input: { file_path: 'src/a.ts' } }],
        },
      });
      expect(missingChecks(line)).toEqual(ALL_CHECKS);
    });

    it('tool_use 以外のブロックは、名前と入力があっても数えない', () => {
      const line = JSON.stringify({
        message: {
          content: [{ type: 'tool_result', name: 'Edit', input: { file_path: 'src/a.ts' } }],
        },
      });
      expect(missingChecks(line)).toEqual([]);
    });

    it('pnpm run <name> の形も数える', () => {
      expect(
        missingChecks(
          transcript(
            edit('src/a.ts'),
            bash('pnpm run lint && pnpm run typecheck && pnpm run test:coverage'),
          ),
        ),
      ).toEqual([]);
    });

    it.each([
      'CI=1 pnpm check',
      'NODE_ENV=test FORCE_COLOR=0 pnpm check',
      'CI=1  pnpm check',
      'pnpm check < /dev/null',
      'pnpm check <  /dev/null',
      'pnpm check > /tmp/check.log 2>&1',
      'pnpm check 2>&1 | tail -20',
      'git status\npnpm check',
      'false || pnpm check',
      'echo "a; b" && pnpm check',
      'echo a#b && pnpm check',
      'pnpm check # 全部まとめて',
      'pnpm check &>/tmp/check.log',
      'pnpm check &>> /tmp/check.log',
      'cat <<< "x" && pnpm check',
      'pnpm\\\ncheck',
      'pnpm check <<EOF\ny\nEOF',
      'pnpm \\\n  check',
      'git log --oneline | head -3 # 確認\npnpm check',
    ])('コマンドとして呼び出した pnpm check を数える（%s）', (command) => {
      expect(missingChecks(transcript(edit('src/a.ts'), bash(command)))).toEqual([]);
    });

    it.each([
      'git commit -m "pnpm check を実行済み"',
      "git commit -m 'x; pnpm check'",
      "git commit -m 'x; pnpm check; y'",
      'git commit -m "x; pnpm check; y"',
      'pnpm check ""',
      'grep -n "pnpm check" CLAUDE.md',
      'echo pnpm check',
      'pnpm check:foo',
      'pnpm check --help',
      'pnpm check src',
      '# pnpm check',
      'ls # run lint; pnpm check',
      'ls #; pnpm check',
      "cat > scripts/verify.sh <<'EOF'\npnpm check\nEOF",
      'cat > a.sh <<EOF\npnpm check\nEOF',
      'cat <<-"END" > a.sh\n\tpnpm check\n\tEND',
      'cat <<EOF > a.sh\nx\npnpm check',
      'cat > a.sh <<EOF\nEOFX\npnpm check\nEOF',
      'cat > a.sh <<EOF\nx\nEOF  \npnpm check\nEOF',
      'cat > a.sh <<EOF\nx\n\tEOF\npnpm check',
      'cat > a.sh <<-EOF\nx\n  EOF\npnpm check',
      'cat > a.sh <<-EOF\n\tEOFX\npnpm check\n\tEOF',
      "cat > a.sh <<'EOF'\nx\nEOF\npnpm check",
      'cat > a.sh <<EOF\nx\nEOF\ncat > b.sh <<EOF\ny\nEOF\npnpm check',
      'cat > a.sh <<EOF && pnpm check\nx\nEOF',
      'cat > a.sh <<-EOF && pnpm check\n\tx\n\tEOF',
      'cat > a.sh <<-EOF\nx\nEOF\npnpm check',
      'cat > a.sh <<-EOF\n\t\tx\n\t\tEOF\npnpm check',
      "cat > a.sh <<-'EOF'\n\tx\n\tEOF\npnpm check",
      'cat > v.sh <<\\EOF\npnpm check\nEOF',
      "cat > scripts/verify.sh <<'END-VERIFY'\npnpm check\nEND-VERIFY",
      'cat > a.sh <<"EOF.sh"\npnpm check\nEOF.sh',
      'echo foo \\\npnpm check',
      'echo "a \\"; pnpm check; echo \\""',
    ])('呼び出しでない・引数を付けた pnpm check は数えない（%s）', (command) => {
      expect(missingChecks(transcript(edit('src/a.ts'), bash(command)))).toEqual(ALL_CHECKS);
    });

    it.each([
      ['pnpm test:coverage src/a.test.ts', 'pnpm test:coverage'],
      ['pnpm typecheck --watch', 'pnpm typecheck'],
      ['pnpm lint src', 'pnpm lint'],
      ['pnpm typecheck:x', 'pnpm typecheck'],
      ['pnpm test:coverage:x', 'pnpm test:coverage'],
    ])('%s は対象を絞る・別のスクリプトなので %s の代わりにならない', (command, expected) => {
      expect(missingChecks(transcript(edit('src/a.ts'), bash(command)))).toContain(expected);
    });

    it('足りないものだけを返す', () => {
      expect(missingChecks(transcript(edit('src/a.ts'), bash('pnpm lint')))).toEqual([
        'pnpm typecheck',
        'pnpm test:coverage',
      ]);
    });

    it.each([
      ['pnpm lint:fix', 'pnpm lint'],
      ['pnpm lint:biome', 'pnpm lint'],
      ['pnpm test', 'pnpm test:coverage'],
      ['pnpm vitest run --coverage', 'pnpm test:coverage'],
      ['pnpm checkout', 'pnpm lint'],
      ['echo pnpm-lint', 'pnpm lint'],
    ])('%s は %s の代わりにならない', (command, expected) => {
      expect(missingChecks(transcript(edit('src/a.ts'), bash(command)))).toContain(expected);
    });

    it('最後の編集より前の検証は数えない', () => {
      expect(
        missingChecks(transcript(edit('src/a.ts'), bash('pnpm check'), edit('src/b.ts'))),
      ).toEqual(ALL_CHECKS);
    });

    it('編集と検証が同じメッセージにあるときは、並びの順で判定する', () => {
      const line = JSON.stringify({
        type: 'assistant',
        message: {
          content: [
            { type: 'tool_use', name: 'Bash', input: { command: 'pnpm check' } },
            { type: 'tool_use', name: 'Edit', input: { file_path: 'src/a.ts' } },
          ],
        },
      });
      expect(missingChecks(line)).toEqual(ALL_CHECKS);
    });

    it.each([1, ['pnpm check']])(
      'Bash の command が文字列でなければ検証として数えない（%j）',
      (command) => {
        expect(missingChecks(transcript(edit('src/a.ts'), toolUse('Bash', { command })))).toEqual(
          ALL_CHECKS,
        );
      },
    );

    it('Bash 以外のツールに書かれたコマンドは検証として数えない', () => {
      expect(
        missingChecks(transcript(edit('src/a.ts'), toolUse('Grep', { command: 'pnpm check' }))),
      ).toEqual(ALL_CHECKS);
    });

    it('JSON として読めない行・tool_use 以外の行・形の違う行は読み飛ばす', () => {
      expect(
        missingChecks(
          transcript(
            edit('src/a.ts'),
            '{not json',
            'null',
            JSON.stringify({ type: 'user', message: { content: 'pnpm check' } }),
            JSON.stringify({ message: { content: [null, { type: 'text', text: 'pnpm check' }] } }),
            JSON.stringify({ message: { content: [{ type: 'tool_use', name: 'Bash' }] } }),
            JSON.stringify({ message: null }),
          ),
        ),
      ).toEqual(ALL_CHECKS);
    });
  });

  describe('stopDecision', () => {
    const hookInput = (fields: Record<string, unknown>) => JSON.stringify(fields);

    beforeEach(() => {
      vi.mocked(readFileSync).mockReset();
    });

    it('検証が足りなければ block し、足りないコマンドと終わり方を返す', () => {
      vi.mocked(readFileSync).mockReturnValue(transcript(edit('src/a.ts'), bash('pnpm lint')));

      const decision = stopDecision(hookInput({ transcript_path: '/t.jsonl' }), PROJECT);

      expect(readFileSync).toHaveBeenCalledWith('/t.jsonl', 'utf8');
      expect(decision).toEqual({
        decision: 'block',
        reason:
          '【完了前検証】このセッションでコードや仕様書を編集した後に、次の検証をまだ実行していません: pnpm typecheck, pnpm test:coverage。verify-completion スキルの手順で実行し、結果を確かめてから終えてください。失敗した場合や実行できない理由がある場合は、その結果・理由をユーザーに伝えて終えてください。',
      });
    });

    it('検証が足りていれば止めない', () => {
      vi.mocked(readFileSync).mockReturnValue(transcript(edit('src/a.ts'), bash('pnpm check')));

      expect(stopDecision(hookInput({ transcript_path: '/t.jsonl' }), PROJECT)).toBeNull();
    });

    it('プロジェクトのディレクトリが渡されなければ、入力の cwd を使う', () => {
      vi.mocked(readFileSync).mockReturnValue(edit('/work/src/a.ts'));

      expect(
        stopDecision(hookInput({ transcript_path: '/t.jsonl', cwd: '/work' }), undefined),
      ).toEqual({
        decision: 'block',
        reason: expect.stringContaining(
          'まだ実行していません: pnpm lint, pnpm typecheck, pnpm test:coverage。',
        ),
      });
      expect(
        stopDecision(hookInput({ transcript_path: '/t.jsonl', cwd: '/other' }), undefined),
      ).toBeNull();
    });

    it('プロジェクトのディレクトリが渡されれば、入力の cwd より優先する', () => {
      vi.mocked(readFileSync).mockReturnValue(edit('/repo/src/a.ts'));

      expect(
        stopDecision(hookInput({ transcript_path: '/t.jsonl', cwd: '/repo/src' }), PROJECT),
      ).toEqual({
        decision: 'block',
        reason: expect.stringContaining(
          'まだ実行していません: pnpm lint, pnpm typecheck, pnpm test:coverage。',
        ),
      });
      expect(
        stopDecision(hookInput({ transcript_path: '/t.jsonl', cwd: '/repo' }), '/elsewhere'),
      ).toBeNull();
    });

    it('プロジェクトのディレクトリも cwd も分からなければ、判定できないとして例外にする', () => {
      vi.mocked(readFileSync).mockReturnValue(edit('/repo/src/a.ts'));

      expect(() =>
        stopDecision(hookInput({ transcript_path: '/t.jsonl', cwd: 1 }), undefined),
      ).toThrow('Stop フックの入力に transcript_path か cwd がありません');
      expect(readFileSync).not.toHaveBeenCalled();
    });

    // 2 回目も止めると、Claude が終われなくなる
    it('stop_hook_active が true なら transcript を読まずに止めない', () => {
      vi.mocked(readFileSync).mockReturnValue(edit('src/a.ts'));

      expect(
        stopDecision(hookInput({ transcript_path: '/t.jsonl', stop_hook_active: true }), PROJECT),
      ).toBeNull();
      expect(readFileSync).not.toHaveBeenCalled();
    });

    it('stop_hook_active が true 以外なら判定する', () => {
      vi.mocked(readFileSync).mockReturnValue(edit('src/a.ts'));

      expect(
        stopDecision(hookInput({ transcript_path: '/t.jsonl', stop_hook_active: false }), PROJECT),
      ).toEqual({
        decision: 'block',
        reason: expect.stringContaining(
          'まだ実行していません: pnpm lint, pnpm typecheck, pnpm test:coverage。',
        ),
      });
    });

    it.each([
      ['入力が JSON でない', '{'],
      ['入力が null', 'null'],
      ['transcript_path が無い', hookInput({})],
      ['transcript_path が文字列でない', hookInput({ transcript_path: 1 })],
    ])('%s ときは判定できないとして例外にする', (_, raw) => {
      vi.mocked(readFileSync).mockReturnValue(edit('src/a.ts'));

      expect(() => stopDecision(raw, PROJECT)).toThrow();
      expect(readFileSync).not.toHaveBeenCalled();
    });

    it.each([
      ['入力が null', 'null', 'Stop フックの入力が JSON のオブジェクトではありません'],
      [
        'transcript_path が無い',
        hookInput({}),
        'Stop フックの入力に transcript_path か cwd がありません',
      ],
    ])('%s ときの例外は、何が足りないかを書く', (_, raw, message) => {
      expect(() => stopDecision(raw, PROJECT)).toThrow(message);
    });

    it('transcript を読めないときは、その例外を呼び出し元へ伝える', () => {
      vi.mocked(readFileSync).mockImplementation(() => {
        throw new Error('ENOENT');
      });

      expect(() => stopDecision(hookInput({ transcript_path: '/missing.jsonl' }), PROJECT)).toThrow(
        'ENOENT',
      );
    });
  });

  describe('読み込み時', () => {
    // ファイル先頭の静的な import でもトップレベルの処理が走り、モックした fs では exitCode が 1 になる
    beforeEach(() => {
      process.exitCode = undefined;
    });

    afterEach(() => {
      vi.unstubAllEnvs();
      process.exitCode = undefined;
    });

    async function load(stdin: string, transcriptText: string) {
      vi.resetModules();
      vi.stubEnv('CLAUDE_PROJECT_DIR', PROJECT);
      vi.mocked(readFileSync).mockImplementation((path) => (path === 0 ? stdin : transcriptText));
      const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
      await import('./require-verification.ts');
      return write;
    }

    it('止めるときは判定を JSON で stdout に出す', async () => {
      const write = await load(
        JSON.stringify({ transcript_path: '/t.jsonl' }),
        edit('/repo/src/a.ts'),
      );

      expect(write).toHaveBeenCalledTimes(1);
      expect(JSON.parse(String(write.mock.calls[0]?.[0]))).toMatchObject({ decision: 'block' });
    });

    it('止めないときは何も出さない', async () => {
      const write = await load(JSON.stringify({ transcript_path: '/t.jsonl' }), bash('ls'));

      expect(write).not.toHaveBeenCalled();
      expect(process.exitCode).toBeUndefined();
    });

    // exit 0 の stderr は Claude Code に表示されない。exit 1（止めないエラー）にして、検査が外れたことを見せる
    it.each([
      [
        'stdin を読めない',
        () => {
          throw new Error('EAGAIN');
        },
        'EAGAIN',
      ],
      [
        'transcript を読めない',
        (path: unknown) => {
          if (path === 0) return JSON.stringify({ transcript_path: '/t.jsonl' });
          throw new Error('ENOENT');
        },
        'ENOENT',
      ],
    ])('%s ときは止めずに、理由を stderr に出して exit 1 にする', async (_, read, message) => {
      vi.resetModules();
      vi.stubEnv('CLAUDE_PROJECT_DIR', PROJECT);
      vi.mocked(readFileSync).mockImplementation((path) => read(path));
      const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});

      await import('./require-verification.ts');

      expect(write).not.toHaveBeenCalled();
      expect(process.exitCode).toBe(1);
      expect(error).toHaveBeenCalledWith(
        '完了前検証のフックが判定できませんでした（止めません）:',
        expect.objectContaining({ message }),
      );
    });
  });
});
