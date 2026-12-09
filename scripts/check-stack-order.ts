// CI: 積み上げ PR（stacked PR）のマージ順と段数を守らせる（仕様: docs/specs/stacked-pr-workflow.md の R2・R3）。
// - PR の base が main でなければ失敗する。親の PR を先に main へマージし、base を main に付け替えるまで通らない
// - base を辿った積み上げが MAX_DEPTH 段を超えたら、循環していたら、原因を示して失敗する
// 親の記録（git config）は CI に無いので、GitHub 上の事実（head が base と同じ名前の、開いている PR）だけで判定する。
// 使い方（環境変数）: BASE_REF（PR の base）・GITHUB_REPOSITORY・GITHUB_TOKEN（base が main でないときだけ使う）
export const MAX_DEPTH = 3;

type ParentLookup = (headRef: string) => Promise<{ base: string } | null>;

/** この PR を 1 段目として、base を辿った段数を数える。循環していたら cycle を立てて、そこで止める */
export async function stackDepth(
  base: string,
  lookup: ParentLookup,
  main = 'main',
): Promise<{ depth: number; cycle: boolean }> {
  let depth = 1;
  const seen = new Set<string>();
  let current = base;
  while (current !== main) {
    if (seen.has(current)) return { depth, cycle: true };
    seen.add(current);
    depth += 1;
    const parent = await lookup(current);
    if (parent === null) break;
    current = parent.base;
  }
  return { depth, cycle: false };
}

/** base が main でない PR が落ちる理由（常に失敗する。base が main のときは呼ばない） */
export async function explainNonMain(
  base: string,
  lookup: ParentLookup,
  main = 'main',
): Promise<string> {
  if ((await lookup(base)) === null) {
    return `base の ${base} を head にする開いた PR がありません。親が既にマージ済みか、存在しないブランチです。base を ${main} に付け替えてください`;
  }
  const { depth, cycle } = await stackDepth(base, lookup, main);
  if (cycle)
    return `base の連鎖が循環しています（${base} から辿り直せません）。base を見直してください`;
  if (depth > MAX_DEPTH) {
    return `積み上げが ${depth} 段になっています（上限は ${MAX_DEPTH} 段）。下の PR のマージを待ってから積み直してください`;
  }
  return `base が ${main} ではありません（${base}）。親の PR（${base}）を先に ${main} へマージし、この PR の base を ${main} に付け替えてください`;
}

/** 失敗のときは理由を、通るときは null を返す */
export async function checkStackOrder(
  base: string,
  lookup: ParentLookup,
  main = 'main',
): Promise<string | null> {
  return base === main ? null : explainNonMain(base, lookup, main);
}

/** head が `ref` の、開いている PR を GitHub の API で探す。API が失敗したら通さずに例外にする */
export function fetchParentLookup(
  repository: string,
  token: string,
  fetchFn: typeof fetch,
): ParentLookup {
  const owner = repository.slice(0, repository.indexOf('/'));
  return async (headRef) => {
    const query = `state=open&head=${encodeURIComponent(`${owner}:${headRef}`)}&per_page=1`;
    const response = await fetchFn(`https://api.github.com/repos/${repository}/pulls?${query}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`GitHub の API が ${response.status} を返しました`);
    const pulls = (await response.json()) as { base: { ref: string } }[];
    const pull = pulls[0];
    return pull ? { base: pull.base.ref } : null;
  };
}

type Env = Record<string, string | undefined>;

/** 終了コードを返す（失敗の理由は err に出す）。判定できないときも、通さずに 1 */
export async function run(
  env: Env,
  fetchFn: typeof fetch,
  err: (message: string) => void,
): Promise<number> {
  const need = (name: string): string | undefined => {
    const value = env[name];
    if (!value) err(`環境変数 ${name} がありません`);
    return value;
  };
  const base = need('BASE_REF');
  if (base === undefined) return 1;
  if (base === 'main') return 0;
  const repository = need('GITHUB_REPOSITORY');
  const token = need('GITHUB_TOKEN');
  if (repository === undefined || token === undefined) return 1;
  try {
    err(await explainNonMain(base, fetchParentLookup(repository, token, fetchFn)));
    return 1;
  } catch (error) {
    err(`stack-order を判定できませんでした: ${error instanceof Error ? error.message : error}`);
    return 1;
  }
}

if (process.argv[1]?.endsWith('check-stack-order.ts')) {
  process.exitCode = await run(process.env, fetch, console.error);
}
