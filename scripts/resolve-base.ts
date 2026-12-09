// `node scripts/resolve-base.ts`: 現在のブランチの「比較の基準（base）」を標準出力に 1 行で出す。
// 積み上げ PR の子は `git config branch.<子>.stackParent <親>` で親を記録し、親との差分だけを基準にする。記録が無ければ origin/main。
// mutation:diff・/create-pr・/qa-plan・/verify-completion は、origin/main を直接書かずここを使う
import { execFileSync } from 'node:child_process';

export const DEFAULT_BASE = 'origin/main';

type Git = (args: string[]) => string | null;

export function resolveBase(branch: string, git: Git): string {
  const parent = git(['config', '--get', `branch.${branch}.stackParent`]);
  if (!parent || branch === 'HEAD') return DEFAULT_BASE;
  // 親が消えているのに origin/main へ黙って落とすと、親の変更まで自分の差分になる
  if (git(['rev-parse', '--verify', '--quiet', parent]) === null) {
    throw new Error(
      `ブランチ ${branch} の親 ${parent} が見つかりません（git config branch.${branch}.stackParent を直すか、--unset してください）`,
    );
  }
  return parent;
}

export function gitRunner(cwd: string): Git {
  return (args) => {
    try {
      return execFileSync('git', args, { cwd, stdio: 'pipe' }).toString().trim();
    } catch {
      return null;
    }
  };
}

/** 標準出力に base を 1 行出す。失敗したら原因を標準エラーに出して 1 を返す */
export function main(git: Git, out: (line: string) => void, err: (line: string) => void): number {
  try {
    out(resolveBase(git(['rev-parse', '--abbrev-ref', 'HEAD']) ?? 'HEAD', git));
    return 0;
  } catch (error) {
    err(String(error instanceof Error ? error.message : error));
    return 1;
  }
}

if (process.argv[1]?.endsWith('resolve-base.ts')) {
  process.exitCode = main(
    gitRunner(process.cwd()),
    (line) => process.stdout.write(`${line}\n`),
    console.error,
  );
}
