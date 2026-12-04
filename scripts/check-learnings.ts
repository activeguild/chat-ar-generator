// 開発中の学び・気づき（docs/learnings/*.md）の形を検査する。
// 「昇格先」を必ず書かせるのは、学びを読み物で終わらせず lint・ルールへ移す判断を毎回させるため
import { existsSync, readFileSync } from 'node:fs';
import { basename, isAbsolute, normalize, sep } from 'node:path';
import { markdownFiles, sections } from './markdown-sections.ts';

export const LEARNINGS_DIR = 'docs/learnings';

export const REQUIRED_SECTIONS = ['起きたこと', '原因', '学び', '昇格先'];

const PROMOTION = '昇格先';
const FILE_NAME = /^(\d{4})-(\d{2})-(\d{2})-[a-z0-9]+(-[a-z0-9]+)*\.md$/;
const PROMOTION_VALUE = /^(済|検討中|不要): \S[^\n]*$/;

export type Violation = { file: string; line: number; reason: string };

function isValidName(name: string): boolean {
  const match = FILE_NAME.exec(name);
  if (!match) return false;
  const [year, month, day] = match.slice(1, 4).map(Number) as [number, number, number];
  // 範囲外の月・日は Date が繰り上げ・繰り下げるので、月が変わったかを見れば日付として正しいかが分かる
  return new Date(Date.UTC(year, month - 1, day)).getUTCMonth() === month - 1;
}

function isOutside(path: string): boolean {
  const normalized = normalize(path);
  return isAbsolute(normalized) || normalized === '..' || normalized.startsWith(`..${sep}`);
}

function promotionProblems(body: string, exists: (path: string) => boolean): string[] {
  const value = body.trim();
  if (!PROMOTION_VALUE.test(value)) {
    return [
      '「昇格先」は「済: `<パス>`」「検討中: <理由>」「不要: <理由>」のどれか 1 つで書いてください',
    ];
  }
  if (!value.startsWith('済')) return [];
  const paths = (value.match(/`[^`]+`/g) ?? []).map((quoted) => quoted.slice(1, -1));
  if (paths.length === 0) {
    return ['「済」には昇格先のファイルを `<パス>` の形で 1 つ以上書いてください'];
  }
  return paths.flatMap((path) => {
    if (isOutside(path)) {
      return [
        `昇格先「${path}」はリポジトリの外です（リポジトリのルートからの相対パスで書いてください）`,
      ];
    }
    return exists(path)
      ? []
      : [`昇格先「${path}」がありません（移動・削除したなら書き直してください）`];
  });
}

/** 学びのファイル名と内容を受け取り、名前・見出し・昇格先の問題を返す */
export function findProblems(
  file: string,
  text: string,
  exists: (path: string) => boolean,
): Violation[] {
  const name = isValidName(basename(file))
    ? []
    : [
        {
          file,
          line: 1,
          reason:
            'ファイル名は「YYYY-MM-DD-<英小文字・数字・ハイフン>.md」にしてください（例: 2026-11-22-route-cache.md）',
        },
      ];
  const found = sections(text);
  const missing = REQUIRED_SECTIONS.filter((section) => !found.some((s) => s.name === section)).map(
    (section) => ({
      file,
      line: 1,
      reason: `見出し「## ${section}」がありません（docs/learnings/README.md の形で書いてください）`,
    }),
  );
  const promotion = found
    .filter((s) => s.name === PROMOTION)
    .flatMap((s) =>
      promotionProblems(s.body, exists).map((reason) => ({ file, line: s.line, reason })),
    );
  return [...name, ...missing, ...promotion];
}

/** dir 配下の学びを検査し、問題を stderr に出して終了コードを返す */
export function main(dir: string): number {
  if (!existsSync(dir)) return 0;
  const violations = markdownFiles(dir).flatMap((file) =>
    findProblems(file, readFileSync(file, 'utf8'), existsSync),
  );
  for (const { file, line, reason } of violations) {
    console.error(`${file}:${line}: ${reason}`);
  }
  return violations.length > 0 ? 1 : 0;
}

process.exitCode = main(LEARNINGS_DIR);
