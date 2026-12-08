// 機能要望から確定した仕様書（docs/specs/*.md）の形を検査する。
// 不明点を残したまま実装・マージしないために、「未決事項」が「なし」でない仕様書を落とす
import { existsSync, readFileSync } from 'node:fs';
import { markdownFiles, sections } from './markdown-sections.ts';

export const SPECS_DIR = 'docs/specs';

export const REQUIRED_SECTIONS = [
  '背景・目的',
  '要件',
  '受入基準',
  'やらないこと',
  '決定事項',
  '未決事項',
  '変更履歴',
];

const OPEN_QUESTIONS = '未決事項';
const RESOLVED = 'なし';

export type Violation = { file: string; line: number; reason: string };

/** 仕様書の内容を受け取り、足りない見出しと残っている未決事項を返す */
export function findProblems(file: string, text: string): Violation[] {
  const found = sections(text);
  const missing = REQUIRED_SECTIONS.filter((name) => !found.some((s) => s.name === name)).map(
    (name) => ({
      file,
      line: 1,
      reason: `見出し「## ${name}」がありません（docs/specs/README.md の形で書いてください）`,
    }),
  );
  const unresolved = found
    .filter((s) => s.name === OPEN_QUESTIONS && s.body.trim() !== RESOLVED)
    .map((s) => ({
      file,
      line: s.line,
      reason:
        '「未決事項」が「なし」ではありません。不明点はユーザーに確認して「決定事項」に移してから、実装・マージしてください',
    }));
  return [...missing, ...unresolved];
}

/** dir 配下の仕様書を検査し、問題を stderr に出して終了コードを返す */
export function main(dir: string): number {
  if (!existsSync(dir)) return 0;
  const violations = markdownFiles(dir).flatMap((file) =>
    findProblems(file, readFileSync(file, 'utf8')),
  );
  for (const { file, line, reason } of violations) {
    console.error(`${file}:${line}: ${reason}`);
  }
  return violations.length > 0 ? 1 : 0;
}

process.exitCode = main(SPECS_DIR);
