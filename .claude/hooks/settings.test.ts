// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

type HookEntry = { matcher: string; hooks: { command: string }[] };

const projectDir = resolve(import.meta.dirname, '../..');
const settings = JSON.parse(readFileSync(resolve(projectDir, '.claude/settings.json'), 'utf8')) as {
  hooks: {
    PreToolUse: HookEntry[];
    PostToolUse?: HookEntry[];
    Stop?: { hooks: { command: string }[] }[];
  };
};

const bashHook = settings.hooks.PreToolUse.find((entry) => entry.matcher === 'Bash');
const command = bashHook?.hooks[0]?.command ?? '';

function runHook(stdin: string, dir = projectDir) {
  return spawnSync('sh', ['-c', command], {
    input: stdin,
    encoding: 'utf8',
    env: {
      ...process.env,
      CLAUDE_PROJECT_DIR: dir,
      PATH: `${dirname(process.execPath)}:${process.env.PATH ?? ''}`,
    },
  });
}

const input = (cmd: string) => JSON.stringify({ tool_input: { command: cmd } });

describe('.claude/settings.json の Bash フック', () => {
  it('Bash のフックとして block-destructive-commands を登録している', () => {
    expect(command).toContain('.claude/hooks/block-destructive-commands.ts');
  });

  it('違反が無ければ何も出さず exit 0', () => {
    const result = runHook(input('pnpm test'));

    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
  });

  it('違反があればフックの理由だけを出して exit 2（止める）', () => {
    const result = runHook(input('git reset --hard'));

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('git reset --hard は禁止されています。');
    expect(result.stderr).not.toContain('フックを実行できません');
  });

  // Claude Code は exit 2 以外の失敗を「止めない」と扱う。フックが動かない環境で素通りさせない
  it('フック自体を実行できないときも exit 2（止める）にし、直し方を出す', () => {
    const result = runHook(input('pnpm test'), '/nonexistent-project-dir');

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('フックを実行できません');
    expect(result.stderr).toContain('Node 24');
  });
});

describe('.claude/settings.json の Stop フック', () => {
  const stopCommand = settings.hooks.Stop?.[0]?.hooks[0]?.command ?? '';
  let transcriptPath = '';

  beforeAll(() => {
    transcriptPath = join(mkdtempSync(join(tmpdir(), 'stop-hook-')), 'transcript.jsonl');
  });

  afterAll(() => {
    rmSync(dirname(transcriptPath), { recursive: true, force: true });
  });

  const toolUse = (name: string, toolInput: Record<string, unknown>) =>
    JSON.stringify({ message: { content: [{ type: 'tool_use', name, input: toolInput }] } });

  function runStop(lines: string[], projectRoot = projectDir) {
    writeFileSync(transcriptPath, lines.join('\n'));
    return spawnSync('sh', ['-c', stopCommand], {
      input: JSON.stringify({ transcript_path: transcriptPath, stop_hook_active: false }),
      encoding: 'utf8',
      env: {
        ...process.env,
        CLAUDE_PROJECT_DIR: projectRoot,
        PATH: `${dirname(process.execPath)}:${process.env.PATH ?? ''}`,
      },
    });
  }

  it('Stop のフックとして require-verification を登録している', () => {
    expect(stopCommand).toContain('.claude/hooks/require-verification.ts');
  });

  it('コードを編集して検証していなければ block の判定を stdout に出す', () => {
    const result = runStop([toolUse('Edit', { file_path: 'src/a.ts' })]);

    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({ decision: 'block' });
    expect(JSON.parse(result.stdout).reason).toContain('verify-completion');
  });

  // Bash のフックと違い、Stop のフックが動かないときは止めない（exit 2 にすると毎回止まって終われない）。
  // 黙って検査が外れないように、動いていないことと直し方は stderr に出す
  it('フック自体を実行できないときは exit 2 にせず（止めない）、検査が動いていないことを出す', () => {
    const result = runStop(
      [toolUse('Edit', { file_path: 'src/a.ts' })],
      '/nonexistent-project-dir',
    );

    expect(result.status).not.toBe(0);
    expect(result.status).not.toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('完了前検証のフックが失敗しました（止めません）');
    expect(result.stderr).toContain('Node 24');
  });

  it('検証していれば何も出さない', () => {
    const result = runStop([
      toolUse('Edit', { file_path: 'src/a.ts' }),
      toolUse('Bash', { command: 'pnpm check' }),
    ]);

    expect(result.status).toBe(0);
    expect(result.stdout).toBe('');
  });
});

describe('.claude/settings.json の PostToolUse フック', () => {
  const entry = settings.hooks.PostToolUse?.find((hook) =>
    hook.hooks[0]?.command.includes('review-after-pr.ts'),
  );
  const postCommand = entry?.hooks[0]?.command ?? '';
  const matcher = new RegExp(`^(?:${entry?.matcher ?? ''})$`);

  function runPost(stdin: string, dir = projectDir) {
    return spawnSync('sh', ['-c', postCommand], {
      input: stdin,
      encoding: 'utf8',
      env: {
        ...process.env,
        CLAUDE_PROJECT_DIR: dir,
        PATH: `${dirname(process.execPath)}:${process.env.PATH ?? ''}`,
      },
    });
  }

  it.each(['Bash', 'mcp__github__create_pull_request'])(
    '%s の後に review-after-pr を動かす',
    (name) => {
      expect(matcher.test(name)).toBe(true);
    },
  );

  it.each(['Edit', 'mcp__github__update_pull_request'])('%s の後には動かさない', (name) => {
    expect(matcher.test(name)).toBe(false);
  });

  it('PR を作ったら /code-review を促す文脈を stdout に出す', () => {
    const result = runPost(
      JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'gh pr create' } }),
    );

    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout).hookSpecificOutput.additionalContext).toContain(
      '/code-review high',
    );
  });

  // 実行済みのツールは取り消せないので、フックが動かなくても止めない（exit 2 にしない）。動いていないことは stderr に出す
  it('フック自体を実行できないときは exit 2 にせず、レビューの促しが動いていないことを出す', () => {
    const result = runPost('{}', '/nonexistent-project-dir');

    expect(result.status).not.toBe(0);
    expect(result.status).not.toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('PR 作成後のレビューを促すフックが失敗しました');
    expect(result.stderr).toContain('/code-review');
  });
});
