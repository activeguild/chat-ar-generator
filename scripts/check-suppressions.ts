// 品質ゲートを個別に無効化するコメントと、コードに残してはいけないコメントを検査する
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const ROOTS = ['src', 'scripts', 'mutators', '.claude/hooks'];

const RULES: { pattern: RegExp; reason: string }[] = [
  {
    pattern: /\b(?:v8|c8|istanbul)\s+ignore\b/,
    reason: 'カバレッジの除外コメントは禁止です。テストを書いてください',
  },
  {
    pattern: /\bmutator-disable\b|\bStryker\s+disable\b/,
    reason:
      'ミューテーションテストの無効化コメントは禁止です。テストを足すか、等価なら mutator accept を使ってください',
  },
  {
    pattern: /@ts-(?:expect-error|nocheck)\b/,
    reason: '型チェックの無効化コメントは禁止です。型を直してください',
  },
  {
    pattern: /(?:\/\/|\/\*|\*).*(?:\b(?:fix(?:es|ed)?|see|close[sd]?|refs?)\s+)#\d/i,
    reason: 'Issue 番号はコミットメッセージと PR に書き、コードのコメントには残しません',
  },
];

export type Violation = { file: string; line: number; reason: string };

/** ファイルの内容を受け取り、禁止されたコメントのある行を返す */
export function findSuppressions(file: string, content: string): Violation[] {
  if (!/\.(?:ts|tsx|scss)$/.test(file) || /\.test\.tsx?$/.test(file)) return [];
  return content.split('\n').flatMap((text, index) =>
    RULES.filter(({ pattern }) => pattern.test(text)).map(({ reason }) => ({
      file,
      line: index + 1,
      reason,
    })),
  );
}

function listFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? listFiles(path) : [path];
  });
}

/** roots 配下を検査し、違反を stderr に出して終了コードを返す */
export function main(roots: string[]): number {
  const violations = roots
    .flatMap(listFiles)
    .flatMap((file) => findSuppressions(file, readFileSync(file, 'utf8')));
  for (const { file, line, reason } of violations) {
    console.error(`${file}:${line}: ${reason}`);
  }
  return violations.length > 0 ? 1 : 0;
}

process.exitCode = main(ROOTS);
