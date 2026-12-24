// design.md のルールのうち、機械的に確かめられるもの（トークンの使い方・共通の部品・文書とコードの食い違い）を検査する。
// 色の生値は check-design-tokens.ts が見る
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DESIGN_FILE = 'design.md';
const TOKENS_FILE = 'src/styles/_variables.scss';
const COMPONENTS_DIR = 'src/components';

/** 自前の <button> を持ってよいファイル。ここに足すときは、先に design.md の 6 章に部品として書く */
export const OWN_BUTTON_FILES = [
  'AlignOthers',
  'Button',
  'EditorOverlay',
  'EditorRow',
  'ExamplePicker',
  'FoldGroup',
  'IconButton',
  'LpThemePicker',
  'NextRequests',
  'PalettePicker',
  'PartsHierarchy',
  'PartsView',
  'PlacePicker',
  'PreviewPanel',
  'ProjectList',
  'SampleChoices',
  'SceneHierarchy',
  'ScenePicker',
  'SplitLayout',
  'SwitchGroup',
].map((name) => `${COMPONENTS_DIR}/${name}/${name}.tsx`);

export type Violation = { file: string; line: number; reason: string };

type SizeRule = { property: RegExp; allowed: (value: string) => boolean; use: string };

// 端末や部品から受け取る値の名前（env() / var() の 1 つ目。予備の値は見る）・関数の名前（rem( / math.max( など）・!important・
// 変数の名前空間（v.$x の v.）は、トークンを使っているかどうかに関わらない
const NEUTRAL =
  /\b(?:env|var)\((?:#\{[^}]*\}|[^,)])*|(?:[\w-]+\.)?[\w-]+(?=\()|!important|[\w-]+\.(?=\$)/g;

/** 値が、names のどれかで始まる変数と keywords だけでできているか */
const onlyTokens = (value: string, names: string[], keywords: string[]) =>
  [...value.replace(NEUTRAL, '').matchAll(/\$?[\w.%-]*[\w%]/g)].every(
    ([word]) => keywords.includes(word) || names.some((name) => word.startsWith(name)),
  );

const tokenRule = (property: RegExp, names: string[], keywords: string[]): SizeRule => ({
  property,
  allowed: (value) => onlyTokens(value, names, keywords),
  use: `${names[0]}* のトークン`,
});

const SIZE_RULES: SizeRule[] = [
  tokenRule(/^font-size$/, ['$font-size-'], ['inherit']),
  tokenRule(/^font-weight$/, ['$font-weight-'], ['inherit']),
  tokenRule(/^line-height$/, ['$line-height-'], ['inherit']),
  tokenRule(
    /^border(-[a-z]+)*-radius$/,
    ['$radius-', '$size-composer-frame'],
    ['0', '50%', 'inherit'],
  ),
  tokenRule(/^z-index$/, ['$z-'], ['auto']),
  {
    property: /^font$/,
    allowed: (value) => value === 'inherit',
    use: 'font-size などの個別の指定',
  },
  tokenRule(
    /^(padding|margin|gap|row-gap|column-gap)(-[a-z]+)*$/,
    ['$spacing-', '$size-'],
    ['0', '0px', 'auto', 'inherit', '100%', '-100%'],
  ),
];

// 行番号が変わらないよう、改行だけは残す
const blankComments = (scss: string) =>
  scss.replace(/\/\*[\s\S]*?\*\/|(?<![:(])\/\/[^\n]*/g, (comment) =>
    comment.replace(/[^\n]/g, ' '),
  );

const lineAt = (content: string, index: number) => content.slice(0, index).split('\n').length;

/** 文字・角丸・重なり・余白に、トークンでない値を書いた宣言を返す */
export function findRawSizes(file: string, content: string): Violation[] {
  const scss = blankComments(content);
  return [
    ...scss.matchAll(/(?<![\w$-])([a-z][a-z-]*)\s*:\s*((?:#\{[^}]*\}|[^;{}])+)(?=[;}])/g),
  ].flatMap((match) => {
    const property = match[1] as string;
    const value = (match[2] as string).trim().replace(/\s+/g, ' ');
    const rule = SIZE_RULES.find((candidate) => candidate.property.test(property));
    if (rule === undefined || rule.allowed(value)) return [];
    const reason = `${rule.use}を使ってください（無ければ design.md とトークンに足す）: ${property}: ${value}`;
    return [{ file, line: lineAt(scss, match.index), reason }];
  });
}

/** 共通の部品を使わずに書いたボタンとアイコンを返す */
export function findOwnParts(file: string, content: string, buttonFiles: string[]): Violation[] {
  const linesOf = (pattern: RegExp) =>
    [...content.matchAll(pattern)].map((match) => lineAt(content, match.index));
  const buttons = linesOf(/<button(?![\w-])/g);
  const icons = linesOf(/<svg(?![\w-])/g).map((line) => ({
    file,
    line,
    reason: 'アイコンは lucide-react を使ってください（design.md の「アイコン」）',
  }));
  if (!buttonFiles.includes(file)) {
    const reason =
      '自前の <button> ではなく Button / IconButton などの部品を使ってください（design.md の 6 章）。新しい形が要るときは、先に 6 章に書いてから scripts/check-design-system.ts の一覧に足します';
    return [...buttons.map((line) => ({ file, line, reason })), ...icons];
  }
  if (buttons.length > 0) return icons;
  const reason =
    '自前の <button> が無くなったので、scripts/check-design-system.ts の一覧から外してください';
  return [{ file, line: 1, reason }, ...icons];
}

/** トークンの定義と design.md の食い違いを返す */
export function findTokenGaps(scss: string, design: string): Violation[] {
  const defined = [...scss.matchAll(/^(\$[\w-]+):/gm)];
  const written = [...design.matchAll(/\$[a-z][\w-]*[\w]/g)];
  const definedNames = new Set(defined.map((match) => match[1]));
  const writtenNames = new Set(written.map((match) => match[0]));
  return [
    ...defined
      .filter((match) => !writtenNames.has(match[1] as string))
      .map((match) => ({
        file: TOKENS_FILE,
        line: lineAt(scss, match.index),
        reason: `${match[1]} の用途が ${DESIGN_FILE} にありません`,
      })),
    ...written
      .filter((match) => !definedNames.has(match[0]))
      .map((match) => ({
        file: DESIGN_FILE,
        line: lineAt(design, match.index),
        reason: `${match[0]} は ${TOKENS_FILE} にありません`,
      })),
  ];
}

/** src/components のフォルダと、design.md の 6 章の表（1 列目が部品の名前）の食い違いを返す */
export function findComponentGaps(components: string[], design: string): Violation[] {
  const start = design.search(/^## 6\./m);
  const head = start < 0 ? '' : design.slice(start);
  const section = head.split(/\n(?=## )/)[0] as string;
  const rows = [...section.matchAll(/^\| `([A-Z]\w*)`/gm)];
  const listed = rows.map((match) => match[1] as string);
  const top = start < 0 ? 1 : lineAt(design, start);
  return [
    ...components
      .filter((name) => !listed.includes(name))
      .map((name) => ({
        file: DESIGN_FILE,
        line: top,
        reason: `6 章に ${COMPONENTS_DIR}/${name} の役割がありません。いつ使う部品かを書いてください`,
      })),
    ...rows
      .filter((match) => !components.includes(match[1] as string))
      .map((match) => ({
        file: DESIGN_FILE,
        line: top - 1 + lineAt(section, match.index),
        reason: `${COMPONENTS_DIR}/${match[1]} がありません。6 章の行を直してください`,
      })),
  ];
}

function listFiles(root: string, dir: string): string[] {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    return entry.isDirectory() ? listFiles(root, path) : [path];
  });
}

/** root のリポジトリを検査し、違反を stderr に出して終了コードを返す */
export function main(root: string, buttonFiles = OWN_BUTTON_FILES): number {
  const read = (file: string) => readFileSync(join(root, file), 'utf8');
  const files = listFiles(root, 'src');
  const design = read(DESIGN_FILE);
  const components = files.flatMap(
    (file) => file.match(/^src\/components\/(\w+)\/\1\.tsx$/)?.[1] ?? [],
  );
  const violations = [
    ...files
      .filter((file) => file.endsWith('.scss') && file !== TOKENS_FILE)
      .flatMap((file) => findRawSizes(file, read(file))),
    ...files
      .filter((file) => file.endsWith('.tsx') && !file.endsWith('.test.tsx'))
      .flatMap((file) => findOwnParts(file, read(file), buttonFiles)),
    ...buttonFiles
      .filter((file) => !files.includes(file))
      .flatMap((file) => findOwnParts(file, '', buttonFiles)),
    ...findTokenGaps(read(TOKENS_FILE), design),
    ...findComponentGaps(components, design),
  ];
  for (const { file, line, reason } of violations) {
    console.error(`${file}:${line}: ${reason}`);
  }
  return violations.length > 0 ? 1 : 0;
}

process.exitCode = main('.');
