// .github/dependabot.yml の ignore（見送った更新）に、理由と見直し日が書かれているかを検査する。
// 見送りは放置されやすいので、項目ごとに見直す日を残させる（期限切れの判定は日付で結果が変わるため、ここではしない）
import { existsSync, readFileSync } from 'node:fs';
import { isMap, isSeq, LineCounter, parseDocument, type Range, visit } from 'yaml';

// Dependabot はどちらの拡張子も読むため、両方を検査する
export const DEPENDABOT_CONFIGS = ['.github/dependabot.yml', '.github/dependabot.yaml'];

const REVIEW_DATE = /見直し: (\d{4})-(\d{2})-(\d{2})(?!\d)/;

export type Violation = { file: string; line: number; reason: string };

/** コメントに、暦として正しい「見直し: YYYY-MM-DD」があるか */
export function hasReviewDate(comment: string | null | undefined): boolean {
  const match = String(comment).match(REVIEW_DATE);
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number) as [number, number, number];
  // 暦にない日（2 月 30 日や 13 月）は翌月以降に繰り上がるので、月がずれる
  return new Date(Date.UTC(year, month - 1, day)).getUTCMonth() === month - 1;
}

/** dependabot.yml の内容を受け取り、見直し日の無い ignore の項目を返す */
export function findProblems(file: string, text: string): Violation[] {
  const lineCounter = new LineCounter();
  const doc = parseDocument(text, { lineCounter });
  const [error] = doc.errors;
  if (error) {
    // prettyErrors（既定で有効）が、すべてのエラーに位置を付ける
    const [start] = error.linePos as [{ line: number }];
    return [{ file, line: start.line, reason: 'YAML として読めません' }];
  }
  // エイリアス先の項目はコメントの位置が追えず、ここでは読み飛ばしてしまう。Dependabot は解決して読むので、書かせない
  const aliases: Violation[] = [];
  visit(doc, {
    Alias(_, node) {
      aliases.push({
        file,
        line: lineCounter.linePos((node.range as Range)[0]).line,
        reason:
          'エイリアス（*name、<<: *name）は使わないでください。ignore の項目のコメントを検査できません',
      });
    },
  });
  if (aliases.length > 0) return aliases;
  const updates = doc.get('updates');
  if (!isSeq(updates)) return [];
  const violations: Violation[] = [];
  for (const update of updates.items) {
    const ignore = isMap(update) ? update.get('ignore') : undefined;
    if (!isSeq(ignore)) continue;
    ignore.items.forEach((item, index) => {
      // 最初の項目の前のコメントは、項目ではなく ignore の列に付く
      const before = index === 0 ? ignore.commentBefore : undefined;
      const own = isMap(item) ? item.commentBefore : undefined;
      if ([before, own].some(hasReviewDate)) return;
      const name = isMap(item) ? item.get('dependency-name') : undefined;
      violations.push({
        file,
        line: lineCounter.linePos((item as { range: [number] }).range[0]).line,
        reason: `ignore の「${name ?? '(名前なし)'}」の直前に、理由と見直し日のコメント（# 見直し: YYYY-MM-DD）がありません`,
      });
    });
  }
  return violations;
}

/** files のうち存在するものを検査し、問題を stderr に出して終了コードを返す */
export function main(files: string[]): number {
  const violations = files
    .filter((file) => existsSync(file))
    .flatMap((file) => findProblems(file, readFileSync(file, 'utf8')));
  for (const { file, line, reason } of violations) {
    console.error(`${file}:${line}: ${reason}`);
  }
  return violations.length > 0 ? 1 : 0;
}

process.exitCode = main(DEPENDABOT_CONFIGS);
