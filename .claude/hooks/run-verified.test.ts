// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { main, type Run, runPnpm, TIMEOUT_MS, VERIFY_SCRIPTS, verifyOne } from './run-verified.ts';
import { readRecords } from './verification-record.ts';

vi.mock('node:child_process', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:child_process')>()),
  spawnSync: vi.fn(),
}));

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'run-verified-'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const clock = () => {
  let tick = 0;
  return () => new Date(Date.UTC(2026, 0, 1, 0, 0, tick++));
};
const deps = (
  run: (script: string) => { status: number | null; signal: string | null; error?: Error },
) => ({
  run,
  fingerprint: () => 'tree',
  now: clock(),
});
const ok = () => ({ status: 0, signal: null });

describe('verifyOne', () => {
  it('終了コード 0 は passed とし、コマンド・時刻・指紋を記録する', () => {
    const record = verifyOne('lint', dir, deps(ok));

    expect(record).toEqual({
      script: 'lint',
      command: 'pnpm run lint',
      startedAt: '2026-01-01T00:00:00.000Z',
      completedAt: '2026-01-01T00:00:01.000Z',
      exitCode: 0,
      status: 'passed',
      treeHash: 'tree',
    });
    expect(readRecords(dir)).toEqual([record]);
  });

  it('0 以外の終了コードは failed（終了コードを残す）', () => {
    const record = verifyOne(
      'typecheck',
      dir,
      deps(() => ({ status: 2, signal: null })),
    );
    expect(record).toMatchObject({ status: 'failed', exitCode: 2, treeHash: 'tree' });
  });

  it('終了コードが取れない（シグナルで終了）は error', () => {
    const record = verifyOne(
      'lint',
      dir,
      deps(() => ({ status: null, signal: 'SIGKILL' })),
    );
    expect(record).toMatchObject({ status: 'error', exitCode: null });
  });

  it('起動できなかった（spawn の error）は error', () => {
    const record = verifyOne(
      'lint',
      dir,
      deps(() => ({ status: null, signal: null, error: new Error('ENOENT') })),
    );
    expect(record).toMatchObject({ status: 'error', exitCode: null });
  });

  it('タイムアウトは timeout', () => {
    const error = Object.assign(new Error('spawnSync pnpm ETIMEDOUT'), { code: 'ETIMEDOUT' });
    const record = verifyOne(
      'build',
      dir,
      deps(() => ({ status: null, signal: 'SIGTERM', error })),
    );
    expect(record).toMatchObject({ status: 'timeout', exitCode: null });
  });

  it('error があるときは終了コードが 0 でも成功にしない', () => {
    const record = verifyOne(
      'lint',
      dir,
      deps(() => ({ status: 0, signal: null, error: new Error('x') })),
    );
    expect(record.status).toBe('error');
  });

  it('実行中に作業ツリーが変わったら、成功でも passed にせず指紋を残さない', () => {
    const hashes = ['before', 'after'];
    const record = verifyOne('lint', dir, {
      run: ok,
      fingerprint: () => hashes.shift() ?? 'extra',
      now: clock(),
    });
    expect(record).toMatchObject({ status: 'error', exitCode: 0, treeHash: null });
  });

  it('実行中に作業ツリーが変わって失敗したときは failed のまま', () => {
    const hashes = ['before', 'after'];
    const record = verifyOne('lint', dir, {
      run: () => ({ status: 1, signal: null }),
      fingerprint: () => hashes.shift() ?? 'extra',
      now: clock(),
    });
    expect(record).toMatchObject({ status: 'failed', treeHash: null });
  });

  it('指紋が取れないときは、理由をログに出し、成功にしない', () => {
    const record = verifyOne('lint', dir, {
      run: ok,
      fingerprint: () => {
        throw new Error('no git');
      },
      now: clock(),
    });
    expect(record).toMatchObject({ status: 'error', exitCode: 0, treeHash: null });
    expect(console.error).toHaveBeenCalledWith(
      '作業ツリーの指紋を取れませんでした（この実行は成功として記録されません）:',
      expect.objectContaining({ message: 'no git' }),
    );
  });

  it('指紋を取るのは対象のディレクトリ', () => {
    const fingerprint = vi.fn(() => 'tree');
    verifyOne('lint', dir, { run: ok, fingerprint, now: clock() });
    expect(fingerprint).toHaveBeenCalledWith(dir);
    expect(fingerprint).toHaveBeenCalledTimes(2);
  });
});

describe('main', () => {
  it('引数なしは全スクリプトを順に実行し、すべて成功なら 0', () => {
    const run = vi.fn<Run>(ok);
    expect(main([], dir, deps(run))).toBe(0);
    expect(run.mock.calls.map(([script]) => script)).toEqual([
      'lint',
      'typecheck',
      'test:coverage',
      'build',
    ]);
    expect(VERIFY_SCRIPTS).toEqual(['lint', 'typecheck', 'test:coverage', 'build']);
    expect(readRecords(dir)).toHaveLength(VERIFY_SCRIPTS.length);
  });

  it('1 つが失敗しても残りを実行し、全体は 1', () => {
    const run = vi.fn((script: string) => ({ status: script === 'lint' ? 1 : 0, signal: null }));
    expect(main([], dir, deps(run))).toBe(1);
    expect(run).toHaveBeenCalledTimes(VERIFY_SCRIPTS.length);
    expect(console.error).toHaveBeenCalledWith('[verify] lint: failed (exit 1)');
    expect(console.error).toHaveBeenCalledWith('[verify] typecheck: passed (exit 0)');
  });

  it('引数で指定したものだけ実行する', () => {
    const run = vi.fn(ok);
    expect(main(['typecheck'], dir, deps(run))).toBe(0);
    expect(run.mock.calls).toEqual([['typecheck']]);
  });

  it('未対応のスクリプトは何も実行せず 2', () => {
    const run = vi.fn(ok);
    expect(main(['lint', 'deploy'], dir, deps(run))).toBe(2);
    expect(run).not.toHaveBeenCalled();
    expect(readRecords(dir)).toEqual([]);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('未対応: deploy'));
  });
});

describe('runPnpm', () => {
  it('pnpm run <script> を、出力をそのまま見せ、タイムアウトを付けて実行する', async () => {
    const { spawnSync } = await import('node:child_process');
    vi.mocked(spawnSync).mockReturnValue({ status: 0, signal: null } as never);

    expect(runPnpm('lint')).toEqual({ status: 0, signal: null, error: undefined });
    expect(spawnSync).toHaveBeenCalledWith('pnpm', ['run', 'lint'], {
      stdio: 'inherit',
      timeout: TIMEOUT_MS,
    });
    expect(TIMEOUT_MS).toBe(900_000);
  });
});

describe('読み込み時', () => {
  const originalArgv = process.argv;
  afterEach(() => {
    process.argv = originalArgv;
    process.exitCode = undefined;
    vi.unstubAllEnvs();
  });

  async function load(argv: string[]) {
    vi.resetModules();
    vi.stubEnv('CLAUDE_PROJECT_DIR', dir);
    process.argv = ['node', ...argv];
    const { spawnSync } = await import('node:child_process');
    vi.mocked(spawnSync).mockReturnValue({ status: 0, signal: null } as never);
    await import('./run-verified.ts');
    return spawnSync;
  }

  it('このファイルが起点でなければ何も実行しない', async () => {
    const spawnSync = await load(['/x/other.ts']);
    expect(spawnSync).not.toHaveBeenCalled();
    expect(process.exitCode).toBeUndefined();
  });

  // 一時ディレクトリは git のリポジトリではないので指紋が取れず、成功は記録されない（exit 1）
  it('CLAUDE_PROJECT_DIR が無ければ、カレントディレクトリで実行して記録する', async () => {
    vi.spyOn(process, 'cwd').mockReturnValue(dir);
    vi.resetModules();
    vi.stubEnv('CLAUDE_PROJECT_DIR', '');
    delete process.env.CLAUDE_PROJECT_DIR;
    process.argv = ['node', '/x/run-verified.ts', 'lint'];
    const { spawnSync } = await import('node:child_process');
    vi.mocked(spawnSync).mockReturnValue({ status: 0, signal: null } as never);
    await import('./run-verified.ts');

    expect(readRecords(dir)).toMatchObject([{ script: 'lint' }]);
  });

  it('起点なら、引数のスクリプトを CLAUDE_PROJECT_DIR で実行して記録し、終了コードに反映する', async () => {
    const spawnSync = await load(['/x/run-verified.ts', 'lint']);

    expect(spawnSync).toHaveBeenCalledTimes(1);
    expect(readRecords(dir)).toMatchObject([{ script: 'lint', status: 'error', exitCode: 0 }]);
    expect(process.exitCode).toBe(1);
  });
});
