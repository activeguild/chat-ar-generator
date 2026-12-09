// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

type HookEntry = { matcher: string; hooks: { command: string; timeout?: number }[] };
type Settings = {
  hooks: { PreToolUse: HookEntry[]; Stop?: { hooks: { command: string; timeout?: number }[] }[] };
  permissions?: { allow?: string[]; ask?: string[]; deny?: string[] };
  sandbox?: {
    enabled?: boolean;
    allowUnsandboxedCommands?: boolean;
    filesystem?: { denyWrite?: string[] };
    network?: { allowedDomains?: string[] };
  };
};

const projectDir = resolve(import.meta.dirname, '../..');
const settings = JSON.parse(
  readFileSync(resolve(projectDir, '.claude/settings.json'), 'utf8'),
) as Settings;

const bashHook = settings.hooks.PreToolUse.find((entry) => entry.matcher === 'Bash');
const command = bashHook?.hooks[0]?.command ?? '';
const protectEntries = settings.hooks.PreToolUse.filter((entry) =>
  entry.hooks.some((hook) => hook.command.includes('protect-config-files.ts')),
);
const protectCommand = protectEntries[0]?.hooks[0]?.command ?? '';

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

describe('.claude/settings.json の保護フック', () => {
  const env = (dir: string) => ({
    ...process.env,
    CLAUDE_PROJECT_DIR: dir,
    PATH: `${dirname(process.execPath)}:${process.env.PATH ?? ''}`,
  });
  const runProtect = (toolInput: Record<string, unknown>, dir = projectDir) =>
    spawnSync('sh', ['-c', protectCommand], {
      input: JSON.stringify({ tool_input: toolInput }),
      encoding: 'utf8',
      env: env(dir),
    });

  // Bash も登録する（コミット前から効く保護対象への書き込みだけを確認するため）
  it('Edit / Write / MultiEdit / NotebookEdit と Bash のすべてで protect-config-files を実行する', () => {
    const matchers = protectEntries.flatMap((entry) => entry.matcher.split('|')).sort();
    expect(matchers).toEqual(['Bash', 'Edit', 'MultiEdit', 'NotebookEdit', 'Write']);
  });

  it('保護フックが動かないとき（node の起動失敗など）は、確認なしで通さず止める（exit 2）', () => {
    const result = runProtect({ file_path: 'src/a.ts' }, '/nonexistent-project-dir');
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('フックを実行できません');
  });

  it('保護対象の Edit と、コミット前から効く保護対象に触れる Bash で ask を返し、それ以外には何も返さない', () => {
    for (const input of [
      { file_path: 'biome.json' },
      { command: 'echo {} > .claude/settings.local.json' },
    ]) {
      const result = runProtect(input);
      expect(result.status).toBe(0);
      expect(JSON.parse(result.stdout).hookSpecificOutput.permissionDecision).toBe('ask');
    }
    expect(runProtect({ file_path: 'src/a.ts' }).stdout).toBe('');
    const bash = runProtect({ command: "sed -i 's/a/b/' biome.json" });
    expect(bash.status).toBe(0);
    expect(bash.stdout).toBe('');
  });
});

describe('.claude/settings.json の permissions と sandbox（保護が無効化されていない）', () => {
  it.each([
    'Bash(sudo *)',
    'Bash(git reset --hard *)',
    'Bash(git push --force *)',
    'Bash(git push -f *)',
  ])('危険な操作 %s は deny', (rule) => {
    expect(settings.permissions?.deny).toContain(rule);
  });

  it.each([
    'Bash(sed -i *)',
    'Bash(perl -i *)',
    'Bash(tee *)',
    'Edit(./.claude/**)',
    'Edit(./scripts/**)',
    'Edit(./.github/**)',
    'Edit(./package.json)',
    'Edit(./biome.json)',
    'Edit(./vitest.config.ts)',
    'Edit(./mutator.accepted.json)',
  ])('保護対象の書き換え %s は ask（人の承認が要る）', (rule) => {
    expect(settings.permissions?.ask).toContain(rule);
  });

  it('allow に、すべての Bash・Edit・Write を許可する広い規則が無い', () => {
    const allow = settings.permissions?.allow ?? [];
    expect(allow.filter((rule) => /^(Bash|Edit|Write)(\(\*\*?\))?$/.test(rule))).toEqual([]);
  });

  it('allow は、QA の実行（/qa-run）に要るコマンドだけ。増やすときは人が確かめる', () => {
    expect(settings.permissions?.allow).toEqual([
      'Bash(pnpm qa:check)',
      'Bash(pnpm qa:check http://localhost:3000)',
      'Bash(node tmp/*/qa-run/*)',
      'Bash(curl -s http://localhost:3000/api/health)',
    ]);
  });

  it('allow の curl は固定の URL だけ（* だと -X POST や別の URL も通り、実際の API を呼べてしまう）', () => {
    const curlRules = (settings.permissions?.allow ?? []).filter((rule) =>
      rule.startsWith('Bash(curl'),
    );
    expect(curlRules).not.toEqual([]);
    expect(curlRules.filter((rule) => rule.includes('*'))).toEqual([]);
  });

  it('sandbox が有効で、サンドボックス外への逃げ道（allowUnsandboxedCommands）が無い', () => {
    expect(settings.sandbox?.enabled).toBe(true);
    expect(settings.sandbox?.allowUnsandboxedCommands).toBe(false);
  });

  it('sandbox で、Bash から保護対象を書き換えられない（denyWrite）', () => {
    expect(settings.sandbox?.filesystem?.denyWrite).toEqual(
      expect.arrayContaining([
        './.claude/settings.json',
        './.claude/hooks',
        './.github/workflows',
        './biome.json',
        './package.json',
        './scripts',
      ]),
    );
  });

  it('sandbox のネットワークは、ワイルドカードなしの明示した宿主だけ', () => {
    const domains = settings.sandbox?.network?.allowedDomains ?? [];
    expect(domains.length).toBeGreaterThan(0);
    expect(domains.every((domain) => /^[a-z0-9.-]+$/.test(domain))).toBe(true);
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

  it('Stop のフックとして require-verification を登録している（作業ツリーの指紋を取れる時間）', () => {
    expect(stopCommand).toContain('.claude/hooks/require-verification.ts');
    expect(settings.hooks.Stop?.[0]?.hooks[0]?.timeout).toBeGreaterThanOrEqual(30);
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
    expect(result.stderr).toContain('完了前検証のフックを起動できませんでした（止めません）');
    expect(result.stderr).toContain('Node 24');
  });
});

// 実際に git のリポジトリと package.json を作り、`pnpm verify` と Stop フックを本物のプロセスで通す（受け入れテスト）
describe('検証の実行記録と Stop フックの結合', () => {
  const stopCommand = settings.hooks.Stop?.[0]?.hooks[0]?.command ?? '';
  const runVerified = resolve(projectDir, '.claude/hooks/run-verified.ts');
  let repo = '';

  const env = () => ({
    ...process.env,
    CLAUDE_PROJECT_DIR: repo,
    PATH: `${dirname(process.execPath)}:${process.env.PATH ?? ''}`,
  });
  const git = (...args: string[]) =>
    spawnSync('git', args, { cwd: repo, encoding: 'utf8', env: env() });
  const setScripts = (scripts: Record<string, string>) => {
    writeFileSync(join(repo, 'package.json'), JSON.stringify({ name: 'tmp', scripts }));
  };
  const passing = {
    lint: 'exit 0',
    typecheck: 'exit 0',
    'test:coverage': 'exit 0',
    build: 'exit 0',
  };
  const verify = (...scripts: string[]) =>
    spawnSync('node', [runVerified, ...scripts], { cwd: repo, encoding: 'utf8', env: env() });

  const editLine = (path: string, extra: object = {}) =>
    JSON.stringify({
      ...extra,
      message: { content: [{ type: 'tool_use', name: 'Edit', input: { file_path: path } }] },
    });
  const bashLine = (command: string) =>
    JSON.stringify({
      message: { content: [{ type: 'tool_use', name: 'Bash', input: { command } }] },
    });
  function stop(lines: string[], extraInput: object = {}) {
    const transcript = join(repo, '..', `${basename(repo)}-transcript.jsonl`);
    writeFileSync(transcript, lines.join('\n'));
    const result = spawnSync('sh', ['-c', stopCommand], {
      input: JSON.stringify({
        transcript_path: transcript,
        stop_hook_active: false,
        ...extraInput,
      }),
      encoding: 'utf8',
      env: env(),
    });
    rmSync(transcript, { force: true });
    return result;
  }
  const blocked = (result: ReturnType<typeof stop>) =>
    result.stdout === ''
      ? null
      : (JSON.parse(result.stdout) as { decision: string; reason: string });

  beforeAll(() => {
    repo = mkdtempSync(join(tmpdir(), 'verify-e2e-'));
    git('init', '-q');
    git('config', 'user.email', 't@example.com');
    git('config', 'user.name', 't');
    writeFileSync(join(repo, '.gitignore'), '.claude/verification/\n');
    mkdirSync(join(repo, 'src'));
    writeFileSync(join(repo, 'src/a.ts'), 'export const a = 1;\n');
    mkdirSync(join(repo, '.claude'));
    cpSync(join(projectDir, '.claude/hooks'), join(repo, '.claude/hooks'), { recursive: true });
    setScripts(passing);
    git('add', '.');
    git('commit', '-q', '-m', 'init');
  });

  beforeEach(() => {
    rmSync(join(repo, '.claude/verification'), { recursive: true, force: true });
    setScripts(passing);
    writeFileSync(join(repo, 'src/a.ts'), 'export const a = 1;\n');
  });

  afterAll(() => {
    rmSync(repo, { recursive: true, force: true });
  });

  it('正常終了した検証の記録があれば、止めない', () => {
    expect(verify().status).toBe(0);

    expect(stop([editLine('src/a.ts')]).stdout).toBe('');
  });

  it('失敗した検証は成功にならず、終了コードつきで止める', () => {
    setScripts({ ...passing, typecheck: 'exit 3' });

    expect(verify().status).toBe(1);

    const decision = blocked(stop([editLine('src/a.ts')]));
    expect(decision?.decision).toBe('block');
    expect(decision?.reason).toContain('pnpm typecheck: 失敗しました（終了コード 3）');
    expect(decision?.reason).not.toContain('pnpm lint:');
  });

  it('検証を実行していなければ未検証として止める', () => {
    expect(blocked(stop([editLine('src/a.ts')]))?.reason).toContain('実行した記録がありません');
  });

  it('文字列だけ検証コマンドがある呼び出し（false && pnpm check / pnpm check の直接実行）は成功にならない', () => {
    const decision = blocked(
      stop([editLine('src/a.ts'), bashLine('false && pnpm check'), bashLine('pnpm check')]),
    );
    expect(decision?.decision).toBe('block');
  });

  it('検証の後にファイルが変更されたら、再検証を求める', () => {
    expect(verify().status).toBe(0);
    writeFileSync(join(repo, 'src/a.ts'), 'export const a = 2;\n');

    expect(blocked(stop([editLine('src/a.ts')]))?.reason).toContain('変更後に再検証が必要です');
  });

  // 判定はスクリプトごとに独立しているので lint だけで確かめる。pnpm の起動は 1 回 0.3〜0.6 秒かかり、
  // 全部の検証を 2 回（8 回起動）にすると、全体実行で Vitest の既定のタイムアウト（5 秒）を超える
  it('変更の後に検証し直せば、止めない', () => {
    expect(verify('lint').status).toBe(0);
    writeFileSync(join(repo, 'src/a.ts'), 'export const a = 2;\n');
    expect(blocked(stop([editLine('docs/specs/a.md')]))?.reason).toContain(
      '変更後に再検証が必要です',
    );

    expect(verify('lint').status).toBe(0);
    expect(stop([editLine('docs/specs/a.md')]).stdout).toBe('');
  });

  it('Bash での変更（sed など）でも、検証の後に変われば再検証を求める', () => {
    expect(verify().status).toBe(0);
    writeFileSync(join(repo, 'src/b.ts'), 'x');

    expect(blocked(stop([editLine('src/a.ts')]))?.decision).toBe('block');
  });

  it('サブエージェントの編集は検証を求め、サブエージェントの「検証しました」は記録にならない', () => {
    const lines = [
      editLine('src/a.ts', { isSidechain: true }),
      bashLine('pnpm verify'),
      JSON.stringify({
        isSidechain: true,
        message: { content: 'lint / typecheck すべて成功しました' },
      }),
    ];
    expect(blocked(stop(lines))?.decision).toBe('block');
  });

  it('transcript を解析できなければ、成功扱いにせず【Stop フック障害】として止める', () => {
    const decision = blocked(stop(['{broken json', editLine('src/a.ts')]));
    expect(decision?.decision).toBe('block');
    expect(decision?.reason).toContain('【Stop フック障害】');
    expect(decision?.reason).not.toContain('【完了前検証】');
  });

  it('transcript を読めなければ（存在しない）、【Stop フック障害】として止める', () => {
    const result = spawnSync('sh', ['-c', stopCommand], {
      input: JSON.stringify({ transcript_path: join(repo, 'missing.jsonl') }),
      encoding: 'utf8',
      env: env(),
    });
    expect(blocked(result)?.reason).toContain('【Stop フック障害】');
  });

  it('壊れた検証の記録は成功の根拠にしない（【Stop フック障害】）', () => {
    mkdirSync(join(repo, '.claude/verification'), { recursive: true });
    writeFileSync(join(repo, '.claude/verification/runs.jsonl'), 'garbage\n');

    expect(blocked(stop([editLine('src/a.ts')]))?.reason).toContain('【Stop フック障害】');
  });

  it('終了コードを取れない検証（シグナルで終了）は未検証', () => {
    setScripts({ ...passing, lint: 'kill -9 $$' });

    expect(verify('lint').status).toBe(1);

    expect(blocked(stop([editLine('docs/specs/a.md')]))?.reason).toContain(
      '結果を確認できませんでした',
    );
  });

  it('検証が成功しても、記録の終了コードが 0 でなければ（改ざん）成功にしない', () => {
    expect(verify('lint').status).toBe(0);
    const file = join(repo, '.claude/verification/runs.jsonl');
    writeFileSync(file, readFileSync(file, 'utf8').replace('"exitCode":0', '"exitCode":1'));

    expect(blocked(stop([editLine('docs/specs/a.md')]))?.decision).toBe('block');
  });

  it('仕様書の編集は lint の成功だけを求める', () => {
    expect(verify('lint').status).toBe(0);

    expect(stop([editLine('docs/specs/a.md')]).stdout).toBe('');
  });

  it('stop_hook_active のときは、検証が無くても止めない（終われなくなるため）', () => {
    expect(stop([editLine('src/a.ts')], { stop_hook_active: true }).stdout).toBe('');
  });
});
