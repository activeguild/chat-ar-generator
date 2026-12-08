// design.md のルール「色の生値はトークン定義ファイル以外に書かない」を機械的に検査する
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const TOKENS_FILE = 'styles/_variables.scss';

const NAMED_COLORS =
  'white|black|red|green|blue|yellow|orange|purple|pink|gray|grey|silver|navy|teal|aqua|cyan|magenta|lime|maroon|olive|brown|gold';
const RAW_COLOR_IN_SCSS = new RegExp(
  [
    '#[0-9a-fA-F]{3,8}\\b',
    '\\b(?:rgb|hsl)a?\\(\\s*\\d',
    // 名前付きの色（color: red; / background: white; など）。$color-red-700 のようなトークン名は除く
    `(?:color|background|border|outline|fill|stroke|shadow)[\\w-]*\\s*:[^;{]*(?<![\\w$-])(?:${NAMED_COLORS})(?![\\w-])`,
  ].join('|'),
);
// .tsx はインライン style などに書かれた HEX だけを見る（'#root' のような ID と区別するため 16 進のみ）
const RAW_HEX_IN_TSX = /['"`]#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})['"`]/;

export type Violation = { file: string; line: number; text: string };

const stripLineComment = (line: string) => line.split('//')[0] as string;

function matchingLines(
  file: string,
  content: string,
  pattern: RegExp,
  normalize = (line: string) => line,
): Violation[] {
  return content
    .split('\n')
    .map((text, index) => ({ file, line: index + 1, text: text.trim() }))
    .filter(({ text }) => pattern.test(normalize(text)));
}

/** root からの相対パスと内容を受け取り、色の生値がある行を返す */
export function findRawColors(file: string, content: string): Violation[] {
  if (file.endsWith('.scss')) {
    if (file === TOKENS_FILE) return [];
    return matchingLines(file, content, RAW_COLOR_IN_SCSS, stripLineComment);
  }
  if (file.endsWith('.tsx') && !file.endsWith('.test.tsx')) {
    return matchingLines(file, content, RAW_HEX_IN_TSX);
  }
  return [];
}

function listFiles(root: string, dir = ''): string[] {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = dir ? `${dir}/${entry.name}` : entry.name;
    return entry.isDirectory() ? listFiles(root, path) : [path];
  });
}

/** root 配下を検査し、違反を stderr に出して終了コードを返す */
export function main(root: string): number {
  const violations = listFiles(root).flatMap((file) =>
    findRawColors(file, readFileSync(join(root, file), 'utf8')),
  );
  for (const { file, line, text } of violations) {
    console.error(
      `${root}/${file}:${line}: 色の生値は ${root}/${TOKENS_FILE} のトークンを使ってください: ${text}`,
    );
  }
  return violations.length > 0 ? 1 : 0;
}

process.exitCode = main('src');
