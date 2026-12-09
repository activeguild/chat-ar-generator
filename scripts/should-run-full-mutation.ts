// CI: 全体のミューテーションテスト（.github/workflows/mutation-full.yml）を、この回に動かすかを決める
// （仕様: docs/specs/ci-minutes-reduction.md の R2〜R4）。
// GitHub の cron は隔週を書けないので、毎週月曜 3:00 日本時間に起動し、ここで偶数週か・変更があるかを見る。
// 使い方（環境変数）: EVENT_NAME（github.event_name）・CURRENT_SHA（github.sha）・GITHUB_REPOSITORY・GITHUB_TOKEN・GITHUB_OUTPUT
import { appendFileSync } from 'node:fs';

export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** mutation-full.yml の全体のジョブの name。履歴からこのジョブが成功した実行を探す */
export const FULL_JOB_NAME = 'Mutation test (full)';

// 週の番号の起点。月曜 3:00 日本時間。ISO 週番号の偶奇は 53 週の年に 2 週続けて奇数になるため使わない
const EPOCH = Date.parse('1970-01-05T03:00:00+09:00');

/** now を含む週の枠（その週の月曜 3:00 日本時間）。定期実行が遅れて起動しても、同じ枠として扱う */
export function slotStart(now: number): number {
  return EPOCH + Math.floor((now - EPOCH) / WEEK_MS) * WEEK_MS;
}

/** 2 週間に 1 回の対象の週か（起点から数えた週の番号が偶数） */
export function isEvenWeek(now: number): boolean {
  return ((slotStart(now) - EPOCH) / WEEK_MS) % 2 === 0;
}

/** lastTestedSha: 全体のミューテーションテストが最後に成功した main のコミット（無ければ null） */
export function decide(
  event: string,
  now: number,
  currentSha: string,
  lastTestedSha: string | null,
): { run: boolean; reason: string } {
  if (event === 'workflow_dispatch') return { run: true, reason: '手動の実行なので実行します' };
  if (event !== 'schedule') throw new Error(`想定していないイベントです: ${event}`);
  if (!isEvenWeek(now)) {
    return { run: false, reason: '奇数週なので実行しません（2 週間に 1 回）' };
  }
  if (lastTestedSha === currentSha) {
    return {
      run: false,
      reason:
        '全体のミューテーションテストが最後に成功したコミットから main が変わっていないため実行しません',
    };
  }
  return {
    run: true,
    reason:
      '偶数週で、全体のミューテーションテストが最後に成功したコミットから main が変わっているため実行します',
  };
}

/**
 * 全体のジョブが最後に成功した main のコミット。前回の枠の時刻ではなく実行の結果で見るので、
 * 起動されなかった回・失敗した回のあとも、成功するまで取りこぼさない。API が失敗したら例外にする
 */
export async function fetchLastTestedSha(
  repository: string,
  token: string,
  fetchFn: typeof fetch,
): Promise<string | null> {
  const get = async <T>(path: string): Promise<T> => {
    const response = await fetchFn(`https://api.github.com/repos/${repository}/${path}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`GitHub の API が ${response.status} を返しました`);
    return (await response.json()) as T;
  };
  // 判定で飛ばした回もワークフローとしては成功なので、全体のジョブ自体の結果を見る
  const { workflow_runs: runs } = await get<{ workflow_runs: { id: number; head_sha: string }[] }>(
    'actions/workflows/mutation-full.yml/runs?branch=main&status=success&per_page=20',
  );
  for (const workflowRun of runs) {
    const { jobs } = await get<{ jobs: { name: string; conclusion: string }[] }>(
      `actions/runs/${workflowRun.id}/jobs?per_page=100`,
    );
    if (jobs.some((job) => job.name === FULL_JOB_NAME && job.conclusion === 'success')) {
      return workflowRun.head_sha;
    }
  }
  return null;
}

type Env = Record<string, string | undefined>;

/** 終了コードを返す。判定できないときは、動かすとも動かさないとも書かずに 1（黙って飛ばさない） */
export async function run(
  env: Env,
  now: () => number,
  fetchFn: typeof fetch,
  write: (file: string, data: string) => void,
  log: (message: string) => void,
): Promise<number> {
  for (const name of [
    'EVENT_NAME',
    'CURRENT_SHA',
    'GITHUB_REPOSITORY',
    'GITHUB_TOKEN',
    'GITHUB_OUTPUT',
  ]) {
    if (!env[name]) {
      log(`環境変数 ${name} がありません`);
      return 1;
    }
  }
  const event = env.EVENT_NAME as string;
  const at = now();
  try {
    // 履歴が要るのは偶数週の定期実行だけ。手動の実行と奇数週は API を呼ばずに決める
    const lastTestedSha =
      event === 'schedule' && isEvenWeek(at)
        ? await fetchLastTestedSha(
            env.GITHUB_REPOSITORY as string,
            env.GITHUB_TOKEN as string,
            fetchFn,
          )
        : null;
    const result = decide(event, at, env.CURRENT_SHA as string, lastTestedSha);
    log(result.reason);
    write(env.GITHUB_OUTPUT as string, `run=${result.run}\n`);
    return 0;
  } catch (error) {
    log(`判定できませんでした: ${(error as Error).message}`);
    return 1;
  }
}

if (process.argv[1]?.endsWith('should-run-full-mutation.ts')) {
  process.exitCode = await run(process.env, Date.now, fetch, appendFileSync, console.error);
}
