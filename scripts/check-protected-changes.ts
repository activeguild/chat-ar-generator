// CI: 品質ゲート・ハーネスを決めるファイル（.claude/hooks/protected-paths.ts）が PR の差分に含まれるとき、人の承認が無ければ落とす。
// フックは Edit / Write には確認を挟むが、Bash の書き換えは（コミット前から効くもの（フック・settings.json・settings.local.json・検証の記録）を除いて）見ないため、最後の砦として差分で見る。
// 承認は、PR に付ける `harness-change-approved` ラベル（ワークフローが環境変数 HARNESS_CHANGE_APPROVED=true にして渡す）。
// 使い方: git diff --name-only <base>...HEAD | node scripts/check-protected-changes.ts
import { readFileSync } from 'node:fs';
import { isProtectedPath } from '../.claude/hooks/protected-paths.ts';

/** 変更されたファイルの一覧（1 行 1 ファイル）から、保護対象のものを返す */
export function protectedChanges(changedFiles: string): string[] {
  return changedFiles
    .split('\n')
    .map((line) => line.trim())
    .filter((file) => isProtectedPath(file));
}

/** 失敗のときは理由を、通るときは null を返す */
export function checkProtectedChanges(changedFiles: string, approved: boolean): string | null {
  const changed = protectedChanges(changedFiles);
  if (changed.length === 0 || approved) return null;
  return `品質ゲート・ハーネスの設定ファイルが変更されています。人のレビューの後、PR に harness-change-approved ラベルを付けてください:\n${changed.map((file) => `  - ${file}`).join('\n')}`;
}

if (process.argv[1]?.endsWith('check-protected-changes.ts')) {
  const reason = checkProtectedChanges(
    readFileSync(0, 'utf8'),
    process.env.HARNESS_CHANGE_APPROVED === 'true',
  );
  if (reason) {
    console.error(reason);
    process.exitCode = 1;
  }
}
