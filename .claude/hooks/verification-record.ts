// 検証コマンドの実行結果の記録。`pnpm verify`（run-verified.ts）が書き、Stop フック（require-verification.ts）が読む。
// 「コマンドを呼んだ」ではなく「そのコマンドが、今の作業ツリーで、終了コード 0 で終わった」事実だけを成功とみなす。
//
// 記録は .claude/verification/runs.jsonl（gitignore 済み）に 1 行 1 実行で追記する。
// 作業ツリーの指紋（treeHash）は、git が管理する・しないに関わらず無視されていない全ファイルの内容のハッシュ。
// 検証の後に 1 バイトでも変われば指紋が変わり、記録は「古い」ものになる
//
// 限界: 記録は同じユーザー権限のファイルなので、Claude が直接書き換えれば偽造できる。
// .claude/verification/ は protected-paths.ts の保護対象（確認を挟む）で、CI が最終的な根拠になる

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const RECORD_DIR = '.claude/verification';
const RECORD_FILE = 'runs.jsonl';

export type RunStatus = 'passed' | 'failed' | 'timeout' | 'error';
export type RunRecord = {
  script: string;
  command: string;
  startedAt: string;
  completedAt: string;
  exitCode: number | null;
  status: RunStatus;
  treeHash: string | null;
};

export type Verdict =
  | { ok: true }
  | { ok: false; reason: 'never' }
  | { ok: false; reason: 'failed'; exitCode: number | null }
  | { ok: false; reason: 'timeout' | 'error' }
  | { ok: false; reason: 'stale'; lastStatus: RunStatus };

const STATUSES: readonly unknown[] = ['passed', 'failed', 'timeout', 'error'];
const MAX_LIST_BYTES = 256 * 1024 * 1024;

function isRunRecord(value: unknown): value is RunRecord {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.script === 'string' &&
    typeof record.command === 'string' &&
    typeof record.startedAt === 'string' &&
    typeof record.completedAt === 'string' &&
    (record.exitCode === null || typeof record.exitCode === 'number') &&
    STATUSES.includes(record.status) &&
    (record.treeHash === null || typeof record.treeHash === 'string')
  );
}

/** 無視されていない全ファイルの、パスと内容から作ったハッシュ。git が使えなければ例外（指紋が取れない＝未検証） */
export function treeFingerprint(dir: string): string {
  const listed = execFileSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    {
      cwd: dir,
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: MAX_LIST_BYTES,
    },
  );
  const files = [...new Set(listed.toString('utf8').split('\0').filter(Boolean))].sort();
  const hash = createHash('sha256');
  for (const file of files) {
    hash.update(`${file}\0`);
    try {
      hash.update(readFileSync(join(dir, file)));
    } catch {
      // 削除済み（index に残っている）・ディレクトリ（submodule）。内容ではなく「読めない」ことを指紋に入れる
      hash.update('<unreadable>');
    }
    hash.update('\0');
  }
  return hash.digest('hex');
}

export function appendRecord(dir: string, record: RunRecord): void {
  mkdirSync(join(dir, RECORD_DIR), { recursive: true });
  appendFileSync(join(dir, RECORD_DIR, RECORD_FILE), `${JSON.stringify(record)}\n`);
}

/** 記録を古い順に返す。ファイルが無ければ空。壊れた行があれば例外（壊れた記録を成功の根拠にしない） */
export function readRecords(dir: string): RunRecord[] {
  let text: string;
  try {
    text = readFileSync(join(dir, RECORD_DIR, RECORD_FILE), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  return text
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line, index) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(line);
      } catch {
        throw new Error(`検証の記録の ${index + 1} 件目を JSON として読めません`);
      }
      if (!isRunRecord(parsed)) {
        throw new Error(`検証の記録の ${index + 1} 件目の形が正しくありません`);
      }
      return parsed;
    });
}

/** script の検証が、いまの作業ツリー（treeHash）で成功したかを記録から判定する */
export function judge(records: RunRecord[], script: string, treeHash: string): Verdict {
  const own = records.filter((record) => record.script === script);
  const current = own.filter((record) => record.treeHash === treeHash).at(-1);
  if (current) {
    if (current.status === 'passed' && current.exitCode === 0) return { ok: true };
    if (current.status === 'failed')
      return { ok: false, reason: 'failed', exitCode: current.exitCode };
    if (current.status === 'passed') return { ok: false, reason: 'error' };
    return { ok: false, reason: current.status };
  }
  const last = own.at(-1);
  return last
    ? { ok: false, reason: 'stale', lastStatus: last.status }
    : { ok: false, reason: 'never' };
}
