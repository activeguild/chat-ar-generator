// @vitest-environment node
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  failureDecision,
  requiredChecks,
  requiredFromTranscript,
  run,
  stopDecision,
  unverified,
} from './require-verification.ts';
import { type RunRecord, readRecords } from './verification-record.ts';

vi.mock('node:fs');
vi.mock('./verification-record.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./verification-record.ts')>()),
  readRecords: vi.fn(),
}));

const PROJECT = '/repo';
const TREE = 'tree-now';
const ALL = ['lint', 'typecheck', 'test:coverage'];

const toolUse = (name: string, input: Record<string, unknown>, extra: object = {}) =>
  JSON.stringify({
    type: 'assistant',
    message: { role: 'assistant', content: [{ type: 'tool_use', name, input }] },
    ...extra,
  });
const edit = (filePath: string, name = 'Edit') => toolUse(name, { file_path: filePath });
const transcript = (...lines: string[]) => lines.join('\n');

const rec = (script: string, overrides: Partial<RunRecord> = {}): RunRecord => ({
  script,
  command: `pnpm run ${script}`,
  startedAt: 's',
  completedAt: 'c',
  exitCode: 0,
  status: 'passed',
  treeHash: TREE,
  ...overrides,
});
const allPassed = () => ALL.map((script) => rec(script));

describe('requiredChecks', () => {
  const use = (name: unknown, input: Record<string, unknown>) => ({ name, input });

  it.each([
    ['編集のツールでない', use('Read', { file_path: 'src/a.ts' })],
    ['Bash', use('Bash', { command: 'sed -i s/a/b/ src/a.ts' })],
    ['ツール名が文字列でない', use(1, { file_path: 'src/a.ts' })],
    ['編集先が無い', use('Edit', {})],
    ['編集先が文字列でない', use('Edit', { file_path: 1 })],
    ['プロジェクトの外', use('Edit', { file_path: '/tmp/a.ts' })],
    ['プロジェクトの親', use('Edit', { file_path: '/a.ts' })],
    ['プロジェクトそのもの', use('Edit', { file_path: '/repo' })],
    ['仕様書以外の Markdown', use('Edit', { file_path: 'docs/a.md' })],
    ['worktree の中の仕様書', use('Edit', { file_path: '.claude/worktrees/x/docs/specs/a.md' })],
  ])('%s ときは何も求めない', (_, toolUse) => {
    expect(requiredChecks(toolUse, PROJECT)).toEqual([]);
  });

  it.each(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])(
    '%s のコードの編集には 3 つ求める',
    (name) => {
      expect(requiredChecks(use(name, { file_path: 'src/a.ts' }), PROJECT)).toEqual(ALL);
    },
  );

  it('NotebookEdit は notebook_path を見る', () => {
    expect(
      requiredChecks(use('NotebookEdit', { notebook_path: '/repo/n.ipynb' }), PROJECT),
    ).toEqual(ALL);
  });

  it.each(['docs/specs/a.md', 'docs/learnings/a.markdown', '/repo/docs/specs/B.MD'])(
    '仕様書・学び（%s）の編集には lint だけ求める',
    (path) => {
      expect(requiredChecks(use('Edit', { file_path: path }), PROJECT)).toEqual(['lint']);
    },
  );

  it('プロジェクトの外の「..」を含むパスは外とみなす', () => {
    expect(requiredChecks(use('Edit', { file_path: '../x/a.ts' }), PROJECT)).toEqual([]);
    expect(requiredChecks(use('Edit', { file_path: '..a/x.ts' }), PROJECT)).toEqual(ALL);
  });
});

describe('requiredFromTranscript', () => {
  it('編集が無ければ空', () => {
    expect(requiredFromTranscript(transcript(toolUse('Bash', { command: 'ls' })), PROJECT)).toEqual(
      [],
    );
    expect(requiredFromTranscript('', PROJECT)).toEqual([]);
  });

  it('編集の種類を合わせて、検証の順に返す', () => {
    expect(
      requiredFromTranscript(transcript(edit('src/a.ts'), edit('docs/specs/a.md')), PROJECT),
    ).toEqual(ALL);
    expect(requiredFromTranscript(edit('docs/specs/a.md'), PROJECT)).toEqual(['lint']);
  });

  it('サブエージェント（isSidechain）の編集も数える', () => {
    expect(
      requiredFromTranscript(
        toolUse('Edit', { file_path: 'src/a.ts' }, { isSidechain: true }),
        PROJECT,
      ),
    ).toEqual(ALL);
  });

  it('空行・content が配列でない行・tool_use でないブロックは読み飛ばす', () => {
    const lines = [
      '',
      '   ',
      JSON.stringify({ message: { content: 'text' } }),
      JSON.stringify({ message: 'x' }),
      JSON.stringify('x'),
      JSON.stringify({
        message: { content: [null, { type: 'text' }, { type: 'tool_use', name: 'Edit' }] },
      }),
      edit('src/a.ts'),
    ];
    expect(requiredFromTranscript(lines.join('\n'), PROJECT)).toEqual(ALL);
  });

  it('type が tool_use でないブロックは、name と input が編集の形でも数えない', () => {
    const block = { type: 'text', name: 'Edit', input: { file_path: 'src/a.ts' } };
    expect(
      requiredFromTranscript(JSON.stringify({ message: { content: [block] } }), PROJECT),
    ).toEqual([]);
  });

  it('JSON として読めない行があれば例外（解析できないものを「編集なし」にしない）', () => {
    expect(() => requiredFromTranscript(transcript('{broken', edit('src/a.ts')), PROJECT)).toThrow(
      'transcript に JSON として読めない行があります',
    );
  });
});

describe('unverified', () => {
  it('必要な検証がすべて今の指紋で成功していれば空', () => {
    expect(unverified(ALL, allPassed(), TREE)).toEqual([]);
  });

  it('必要でない検証の失敗は見ない', () => {
    expect(
      unverified(['lint'], [rec('lint'), rec('build', { status: 'failed', exitCode: 1 })], TREE),
    ).toEqual([]);
  });

  it.each([
    [[], 'pnpm lint: 実行した記録がありません'],
    [[rec('lint', { status: 'failed', exitCode: 3 })], 'pnpm lint: 失敗しました（終了コード 3）'],
    [[rec('lint', { status: 'timeout', exitCode: null })], 'pnpm lint: タイムアウトしました'],
    [
      [rec('lint', { status: 'error', exitCode: null })],
      'pnpm lint: 結果を確認できませんでした（終了コード不明・実行中に作業ツリーが変わった等）',
    ],
    [
      [rec('lint', { treeHash: 'old' })],
      'pnpm lint: 最後の変更より後に成功した記録がありません（直近の結果: passed。変更後に再検証が必要です）',
    ],
  ])('成功でないものは理由つきで返す（%#）', (records, message) => {
    expect(unverified(['lint'], records, TREE)).toEqual([message]);
  });
});

describe('stopDecision', () => {
  const hookInput = (fields: Record<string, unknown>) => JSON.stringify(fields);
  const fingerprint = () => TREE;

  beforeEach(() => {
    vi.mocked(readFileSync).mockReset();
    vi.mocked(readRecords).mockReset();
    vi.mocked(readRecords).mockReturnValue([]);
  });

  it('編集して検証の記録が無ければ block し、理由・`pnpm verify`・報告だけでは足りないことを返す', () => {
    vi.mocked(readFileSync).mockReturnValue(edit('src/a.ts'));

    const decision = stopDecision(hookInput({ transcript_path: '/t.jsonl' }), PROJECT, fingerprint);

    expect(readFileSync).toHaveBeenCalledWith('/t.jsonl', 'utf8');
    expect(readRecords).toHaveBeenCalledWith(PROJECT);
    expect(decision?.decision).toBe('block');
    expect(decision?.reason).toBe(
      '【完了前検証】このセッションでコードや仕様書を編集しましたが、いまの状態で成功した検証の記録がありません。\n' +
        'pnpm lint: 実行した記録がありません\npnpm typecheck: 実行した記録がありません\npnpm test:coverage: 実行した記録がありません\n' +
        '検証は `pnpm verify`（verify-completion スキル）で実行してください。実行した結果だけが記録され、コマンドを呼んだだけ・サブエージェントの報告だけでは検証済みになりません。失敗した場合や実行できない理由がある場合は、その結果・理由をユーザーに伝えて終えてください。',
    );
  });

  it('文字列だけ検証コマンドがあっても（false && pnpm check）、記録が無ければ止める', () => {
    vi.mocked(readFileSync).mockReturnValue(
      transcript(edit('src/a.ts'), toolUse('Bash', { command: 'false && pnpm check' })),
    );
    expect(stopDecision(hookInput({ transcript_path: '/t' }), PROJECT, fingerprint)?.decision).toBe(
      'block',
    );
  });

  it('失敗した検証は、終了コードつきで止める', () => {
    vi.mocked(readFileSync).mockReturnValue(edit('src/a.ts'));
    vi.mocked(readRecords).mockReturnValue([
      rec('lint'),
      rec('typecheck', { status: 'failed', exitCode: 2 }),
      rec('test:coverage'),
    ]);

    const reason = stopDecision(hookInput({ transcript_path: '/t' }), PROJECT, fingerprint)?.reason;

    expect(reason).toContain('pnpm typecheck: 失敗しました（終了コード 2）');
    expect(reason).not.toContain('pnpm lint:');
  });

  it('検証の後にファイルが変われば（指紋が違えば）再検証を求める', () => {
    vi.mocked(readFileSync).mockReturnValue(edit('src/a.ts'));
    vi.mocked(readRecords).mockReturnValue(allPassed());

    expect(
      stopDecision(hookInput({ transcript_path: '/t' }), PROJECT, () => 'changed')?.reason,
    ).toContain('変更後に再検証が必要です');
  });

  it('すべて今の指紋で成功していれば止めない', () => {
    vi.mocked(readFileSync).mockReturnValue(edit('src/a.ts'));
    vi.mocked(readRecords).mockReturnValue(allPassed());

    expect(stopDecision(hookInput({ transcript_path: '/t' }), PROJECT, fingerprint)).toBeNull();
  });

  it('編集が無ければ、記録も指紋も見ずに止めない', () => {
    vi.mocked(readFileSync).mockReturnValue(toolUse('Bash', { command: 'ls' }));
    const spy = vi.fn(fingerprint);

    expect(stopDecision(hookInput({ transcript_path: '/t' }), PROJECT, spy)).toBeNull();
    expect(spy).not.toHaveBeenCalled();
    expect(readRecords).not.toHaveBeenCalled();
  });

  it('stop_hook_active のときは何も読まずに止めない（終われなくなるため）', () => {
    expect(
      stopDecision(
        hookInput({ transcript_path: '/t', stop_hook_active: true }),
        PROJECT,
        fingerprint,
      ),
    ).toBeNull();
    expect(readFileSync).not.toHaveBeenCalled();
  });

  it('プロジェクトのディレクトリが渡されなければ、入力の cwd を使う', () => {
    vi.mocked(readFileSync).mockReturnValue(edit('/work/src/a.ts'));
    const spy = vi.fn(fingerprint);

    expect(
      stopDecision(hookInput({ transcript_path: '/t', cwd: '/work' }), undefined, spy)?.decision,
    ).toBe('block');
    expect(spy).toHaveBeenCalledWith('/work');
    expect(readRecords).toHaveBeenCalledWith('/work');
  });

  it('CLAUDE_PROJECT_DIR があれば cwd より優先する', () => {
    vi.mocked(readFileSync).mockReturnValue(edit('/repo/src/a.ts'));
    expect(
      stopDecision(hookInput({ transcript_path: '/t', cwd: '/work' }), PROJECT, fingerprint)
        ?.decision,
    ).toBe('block');
  });

  it.each([
    ['配列', '[]', PROJECT, 'transcript_path か cwd がありません'],
    ['null', 'null', PROJECT, 'JSON のオブジェクトではありません'],
    ['transcript_path が無い', '{"cwd":"/w"}', undefined, 'transcript_path か cwd がありません'],
    [
      'transcript_path が文字列でない',
      '{"transcript_path":1}',
      PROJECT,
      'transcript_path か cwd がありません',
    ],
    [
      'cwd も project dir も無い',
      '{"transcript_path":"/t"}',
      undefined,
      'transcript_path か cwd がありません',
    ],
    ['JSON でない', 'x', PROJECT, 'JSON'],
  ])('入力が不正（%s）なら例外にする', (_, raw, dir, message) => {
    expect(() => stopDecision(raw, dir, fingerprint)).toThrow(message);
  });

  it.each([
    [
      'transcript を読めない',
      () =>
        vi.mocked(readFileSync).mockImplementation(() => {
          throw new Error('ENOENT');
        }),
      'ENOENT',
    ],
    [
      '記録が壊れている',
      () => {
        vi.mocked(readFileSync).mockReturnValue(edit('src/a.ts'));
        vi.mocked(readRecords).mockImplementation(() => {
          throw new Error('壊れた記録');
        });
      },
      '壊れた記録',
    ],
  ])('%s ときは例外にする', (_, setup, message) => {
    setup();
    expect(() => stopDecision(hookInput({ transcript_path: '/t' }), PROJECT, fingerprint)).toThrow(
      message,
    );
  });

  it('指紋が取れないときは例外にする（成功とみなさない）', () => {
    vi.mocked(readFileSync).mockReturnValue(edit('src/a.ts'));
    expect(() =>
      stopDecision(hookInput({ transcript_path: '/t' }), PROJECT, () => {
        throw new Error('no git');
      }),
    ).toThrow('no git');
  });
});

describe('failureDecision / run', () => {
  beforeEach(() => {
    vi.mocked(readFileSync).mockReset();
    vi.mocked(readRecords).mockReset();
    vi.mocked(readRecords).mockReturnValue([]);
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('障害の判定は、検証の失敗と区別できる見出しと理由を持つ', () => {
    const decision = failureDecision(new Error('boom'));
    expect(decision.decision).toBe('block');
    expect(decision.reason).toContain('【Stop フック障害】');
    expect(decision.reason).toContain('検証が失敗したのではありません）: boom');
    expect(decision.reason).not.toContain('【完了前検証】');
    expect(failureDecision('text').reason).toContain(': text');
  });

  it('判定できなければ障害として block する（通さない）', () => {
    vi.mocked(readFileSync).mockImplementation(() => {
      throw new Error('ENOENT');
    });
    const out = JSON.parse(run(JSON.stringify({ transcript_path: '/t' }), PROJECT));
    expect(out.decision).toBe('block');
    expect(out.reason).toContain('【Stop フック障害】');
    expect(console.error).toHaveBeenCalledWith(
      '完了前検証のフックが判定できませんでした:',
      expect.objectContaining({ message: 'ENOENT' }),
    );
  });

  it('入力が JSON でなくても障害として block する', () => {
    expect(JSON.parse(run('not json', PROJECT)).reason).toContain('【Stop フック障害】');
  });

  it('stop_hook_active のときは、記録や transcript を読めなくても止めない（終われなくなるため）', () => {
    vi.mocked(readFileSync).mockImplementation(() => {
      throw new Error('ENOENT');
    });
    expect(run(JSON.stringify({ transcript_path: '/t', stop_hook_active: true }), PROJECT)).toBe(
      '',
    );
  });

  it('障害でなければ判定を JSON で返し、止めないときは空', () => {
    vi.mocked(readFileSync).mockReturnValue(edit('/repo/src/a.ts'));
    expect(
      JSON.parse(run(JSON.stringify({ transcript_path: '/t' }), PROJECT, () => TREE)),
    ).toMatchObject({
      decision: 'block',
      reason: expect.stringContaining('【完了前検証】'),
    });
    vi.mocked(readFileSync).mockReturnValue('');
    expect(run(JSON.stringify({ transcript_path: '/t' }), PROJECT)).toBe('');
  });
});

describe('読み込み時', () => {
  beforeEach(() => {
    vi.mocked(readFileSync).mockReset();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  async function load(read: (path: unknown) => string) {
    vi.resetModules();
    vi.stubEnv('CLAUDE_PROJECT_DIR', PROJECT);
    vi.mocked(readFileSync).mockImplementation((path) => read(path));
    const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await import('./require-verification.ts');
    return { write, error };
  }

  it('判定を stdout に出す（stdin の読み込みは fd 0）', async () => {
    const { write } = await load((path) =>
      path === 0 ? JSON.stringify({ transcript_path: '/t' }) : edit('/repo/src/a.ts'),
    );
    expect(write).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(write.mock.calls[0]?.[0]))).toMatchObject({ decision: 'block' });
  });

  it('止めないときは何も出さない', async () => {
    const { write } = await load((path) =>
      path === 0 ? JSON.stringify({ transcript_path: '/t' }) : '',
    );
    expect(write).not.toHaveBeenCalled();
  });

  it('stdin を読めないときも、障害として block する', async () => {
    const { write, error } = await load(() => {
      throw new Error('EAGAIN');
    });
    expect(JSON.parse(String(write.mock.calls[0]?.[0])).reason).toContain('【Stop フック障害】');
    expect(error).toHaveBeenCalledWith(
      '完了前検証のフックが stdin を読めませんでした:',
      expect.objectContaining({ message: 'EAGAIN' }),
    );
  });
});
