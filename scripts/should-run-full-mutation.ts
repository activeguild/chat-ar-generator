// CI: 全体のミューテーションテスト（.github/workflows/mutation-full.yml）を、この回に動かすかを決める
// （仕様: docs/specs/ci-minutes-reduction.md の R2〜R4）。
// GitHub の cron は隔週を書けないので、毎週月曜 3:00 日本時間に起動し、ここで偶数週か・変更があるかを見る。
// 使い方（環境変数）: EVENT_NAME（github.event_name）・LAST_COMMIT_AT（main の最新コミットの UNIX 秒）・GITHUB_OUTPUT
import { appendFileSync } from 'node:fs';

export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

// 週の番号の起点。月曜 3:00 日本時間。ISO 週番号の偶奇は 53 週の年に 2 週続けて奇数になるため使わない
const EPOCH = Date.parse('1970-01-05T03:00:00+09:00');

/** now を含む週の枠（その週の月曜 3:00 日本時間）。定期実行が遅れて起動しても、同じ枠として扱う */
export function slotStart(now: number): number {
  return EPOCH + Math.floor((now - EPOCH) / WEEK_MS) * WEEK_MS;
}

export function decide(
  event: string,
  now: number,
  lastCommitAt: number,
): { run: boolean; reason: string } {
  if (event === 'workflow_dispatch') return { run: true, reason: '手動の実行なので実行します' };
  if (event !== 'schedule') throw new Error(`想定していないイベントです: ${event}`);
  const slot = slotStart(now);
  if (((slot - EPOCH) / WEEK_MS) % 2 === 1) {
    return { run: false, reason: '奇数週なので実行しません（2 週間に 1 回）' };
  }
  // 前回の実行の記録ではなく前回の枠の時刻と比べる（前回が遅れて起動しても、取りこぼしは出ない。重なるだけ）
  if (lastCommitAt <= slot - 2 * WEEK_MS) {
    return {
      run: false,
      reason: '前回の枠（14 日前）より後に main へのコミットが無いため実行しません',
    };
  }
  return { run: true, reason: '偶数週で、前回の枠より後に main へのコミットがあるため実行します' };
}

type Env = Record<string, string | undefined>;

/** 終了コードを返す。判定できないときは、動かすとも動かさないとも書かずに 1 */
export function run(
  env: Env,
  now: () => number,
  write: (file: string, data: string) => void,
  log: (message: string) => void,
): number {
  for (const name of ['EVENT_NAME', 'LAST_COMMIT_AT', 'GITHUB_OUTPUT']) {
    if (!env[name]) {
      log(`環境変数 ${name} がありません`);
      return 1;
    }
  }
  const lastCommitAt = Number(env.LAST_COMMIT_AT);
  if (Number.isNaN(lastCommitAt)) {
    log(`LAST_COMMIT_AT が数ではありません: ${env.LAST_COMMIT_AT}`);
    return 1;
  }
  try {
    const result = decide(env.EVENT_NAME as string, now(), lastCommitAt * 1000);
    log(result.reason);
    write(env.GITHUB_OUTPUT as string, `run=${result.run}\n`);
    return 0;
  } catch (error) {
    log(`判定できませんでした: ${(error as Error).message}`);
    return 1;
  }
}

if (process.argv[1]?.endsWith('should-run-full-mutation.ts')) {
  process.exitCode = run(process.env, Date.now, appendFileSync, console.error);
}
