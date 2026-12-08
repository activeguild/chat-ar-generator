// `pnpm verify [script...]`: 検証のスクリプトを 1 つずつ実行し、終了コードと作業ツリーの指紋を記録する。
// 引数が無ければ VERIFY_SCRIPTS を全部。1 つが失敗しても残りを実行する（失敗を全部見てから直すため）。
// 1 つでも成功でなければ exit 1
import { spawnSync } from 'node:child_process';
import { appendRecord, type RunRecord, treeFingerprint } from './verification-record.ts';

export const VERIFY_SCRIPTS = ['lint', 'typecheck', 'test:coverage', 'build'];
export const TIMEOUT_MS = 15 * 60 * 1000;

type Result = { status: number | null; signal: string | null; error?: Error };
export type Run = (script: string) => Result;
type Deps = { run: Run; fingerprint: (dir: string) => string; now: () => Date };

export function runPnpm(script: string): Result {
  const { status, signal, error } = spawnSync('pnpm', ['run', script], {
    stdio: 'inherit',
    timeout: TIMEOUT_MS,
  });
  return { status, signal, error };
}

function safeFingerprint(dir: string, fingerprint: Deps['fingerprint']): string | null {
  try {
    return fingerprint(dir);
  } catch (error) {
    console.error(
      '作業ツリーの指紋を取れませんでした（この実行は成功として記録されません）:',
      error,
    );
    return null;
  }
}

/** 1 つのスクリプトを実行して記録する。実行中に作業ツリーが変わった・指紋が取れない場合は成功にしない */
export function verifyOne(script: string, dir: string, deps: Deps): RunRecord {
  const startedAt = deps.now().toISOString();
  const before = safeFingerprint(dir, deps.fingerprint);
  const result = deps.run(script);
  const after = safeFingerprint(dir, deps.fingerprint);
  const treeHash = before !== null && before === after ? before : null;

  let status: RunRecord['status'];
  if (result.error && (result.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') {
    status = 'timeout';
  } else if (result.error || result.status === null) {
    status = 'error';
  } else if (result.status !== 0) {
    status = 'failed';
  } else {
    status = treeHash === null ? 'error' : 'passed';
  }

  const record: RunRecord = {
    script,
    command: `pnpm run ${script}`,
    startedAt,
    completedAt: deps.now().toISOString(),
    exitCode: result.status,
    status,
    treeHash,
  };
  appendRecord(dir, record);
  return record;
}

export function verifyAll(scripts: string[], dir: string, deps: Deps): RunRecord[] {
  return (scripts.length > 0 ? scripts : VERIFY_SCRIPTS).map((script) =>
    verifyOne(script, dir, deps),
  );
}

export function main(argv: string[], dir: string, deps: Deps): number {
  const unknown = argv.filter((script) => !VERIFY_SCRIPTS.includes(script));
  if (unknown.length > 0) {
    console.error(
      `検証できるのは ${VERIFY_SCRIPTS.join(' / ')} です。未対応: ${unknown.join(', ')}`,
    );
    return 2;
  }
  const records = verifyAll(argv, dir, deps);
  for (const record of records) {
    console.error(`[verify] ${record.script}: ${record.status} (exit ${record.exitCode})`);
  }
  return records.every((record) => record.status === 'passed') ? 0 : 1;
}

if (process.argv[1]?.endsWith('run-verified.ts')) {
  process.exitCode = main(process.argv.slice(2), process.env.CLAUDE_PROJECT_DIR ?? process.cwd(), {
    run: runPnpm,
    fingerprint: treeFingerprint,
    now: () => new Date(),
  });
}
