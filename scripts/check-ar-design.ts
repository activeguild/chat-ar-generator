// design-ar.md のルール「色・文字の大きさ・角丸は、決めた値だけを使う」を runtime/*.css で検査する
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export type Violation = { file: string; line: number; text: string; rule: string };
type Declaration = { selector: string; property: string; value: string; line: number };

const COLOR_NAMES =
  'aqua|black|blue|brown|coral|crimson|cyan|fuchsia|gold|gray|green|grey|indigo|ivory|khaki|lavender|lime|magenta|maroon|navy|olive|orange|orchid|pink|plum|purple|red|salmon|silver|snow|tan|teal|tomato|turquoise|violet|wheat|white|yellow';
const RAW_COLOR = new RegExp(
  `#[0-9a-f]{3,8}\\b|\\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\\(|(?<![\\w-])(?:${COLOR_NAMES})(?![\\w-])`,
  'i',
);
const RADIUS = /^(?:0|50%|999px|inherit|var\(--radius-[\w-]+\))$/;

// 利用者が選ぶ LP の部品と、AR の画面ではないもの（机のプレビュー・PC で画像を見せる画面・編集画面の印）
const OUT_OF_SCOPE =
  /^(?:body:not\(\.by-pointer\) )?(?:\.lp-|#lp[A-Z]|\.intro\b|\.ring\b|#start\b|#go\b|\.editing|\.target-|#bg\b|body\.nocam\b|body\.desk\b|body\.image-tracking$)/;
// 「使い方」は LP の中にあるが、中身の見た目は design-ar.md で決めている
const IN_SCOPE = /\.lp-how\b/;
// 残りの秒数は離れて読むので、文字の段階によらず画面いっぱいに出す
const FREE_TEXT_SIZE = /^#photoCount$/;

/** コメントと url() の中身を、行の数を変えずに消す */
const blank = (css: string) =>
  css.replace(/\/\*[\s\S]*?\*\/|url\("[^"]*"\)/g, (found) => found.replace(/[^\n]/g, ' '));

function declarations(css: string): Declaration[] {
  const found: Declaration[] = [];
  const preludes: string[] = [];
  let line = 1;
  let start = 1;
  let text = '';
  const declare = () => {
    const at = text.indexOf(':');
    if (at < 0) return;
    found.push({
      selector: preludes.at(-1) ?? '',
      property: text.slice(0, at).trim(),
      value: text.slice(at + 1).trim(),
      line: start,
    });
  };
  for (const char of blank(css)) {
    if (char === '\n') line += 1;
    if (char === '{') preludes.push(text.trim());
    else if (char === ';' || char === '}') declare();
    if (char === '}') preludes.pop();
    if (char === '{' || char === ';' || char === '}') {
      text = '';
    } else if (text !== '' || char.trim() !== '') {
      if (text === '') start = line;
      text += char;
    }
  }
  return found;
}

function brokenRule({ selector, property, value }: Declaration): string | null {
  const selectors = selector.split(',').map((part) => part.trim());
  if (selectors.every((part) => OUT_OF_SCOPE.test(part) && !IN_SCOPE.test(part))) return null;
  // 切り抜き（mask）の黒は濃さを表すだけで、画面に出る色ではない
  const shows = selector !== ':root' && !property.includes('mask');
  if (shows && RAW_COLOR.test(value)) return '色は :root のトークンを使ってください';
  if (property === 'font' && value !== 'inherit') {
    return 'font でまとめず、文字の大きさは font-size に --text-* で書いてください';
  }
  const sizeIsFree = value === 'inherit' || value.includes('var(--text-');
  if (property === 'font-size' && !sizeIsFree && !selectors.every((s) => FREE_TEXT_SIZE.test(s))) {
    return '文字の大きさは --text-* を使ってください';
  }
  const rounded = /^border-(?:[\w-]+-)?radius$/.test(property);
  if (rounded && !value.split(/\s+/).every((part) => RADIUS.test(part))) {
    return '角丸は --radius-*・50%・999px・0 を使ってください';
  }
  return null;
}

/** 1 つの CSS から、design-ar.md で決めていない値の宣言を返す */
export function findArDesignViolations(file: string, css: string): Violation[] {
  return declarations(css).flatMap((declaration) => {
    const rule = brokenRule(declaration);
    if (rule === null) return [];
    const { property, value, line } = declaration;
    return [{ file, line, text: `${property}: ${value}`, rule }];
  });
}

/** root の直下の CSS を検査し、違反を stderr に出して終了コードを返す */
export function main(root: string): number {
  const violations = readdirSync(root)
    .filter((file) => file.endsWith('.css'))
    .flatMap((file) => findArDesignViolations(file, readFileSync(join(root, file), 'utf8')));
  for (const { file, line, text, rule } of violations) {
    console.error(`${root}/${file}:${line}: ${rule}（design-ar.md）: ${text}`);
  }
  return violations.length > 0 ? 1 : 0;
}

process.exitCode = main('runtime');
