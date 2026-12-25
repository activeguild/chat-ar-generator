import type { ArConfig } from '../ar/config';
import type { Lp } from './config';

type Look = Pick<Lp, 'textColor' | 'buttonColor' | 'buttonTextColor' | 'font' | 'buttonRadius'> & {
  background: Extract<Lp['background'], { type: 'solid' | 'gradient' }>;
};

/** LP の見た目をまとめて変えるセット（docs/specs/editor-lp-theme.md） */
export type LpTheme = { id: string; name: string; look: Look };

const solid = (color: string) => ({ type: 'solid', color }) as const;
const gradient = (from: string, to: string) => ({ type: 'gradient', from, to }) as const;

type Colors = [text: string, button: string, buttonText: string];

const theme = (
  id: string,
  name: string,
  background: Look['background'],
  [textColor, buttonColor, buttonTextColor]: Colors,
  font: Lp['font'],
  buttonRadius: Lp['buttonRadius'],
): LpTheme => ({
  id,
  name,
  look: { background, textColor, buttonColor, buttonTextColor, font, buttonRadius },
});

/** いつでも使えるセット */
export const LP_BASIC_THEMES: readonly LpTheme[] = [
  theme(
    'simple',
    'シンプル',
    solid('#FFFFFF'),
    ['#222222', '#222222', '#FFFFFF'],
    'gothic',
    'square',
  ),
  theme(
    'pop',
    'ポップ',
    gradient('#FFE45C', '#FFB3C7'),
    ['#2A123D', '#C2185B', '#FFFFFF'],
    'rounded',
    'pill',
  ),
  theme(
    'sea',
    '海',
    gradient('#E3F7FB', '#9BE3E8'),
    ['#042534', '#0A5C99', '#FFFFFF'],
    'gothic',
    'rounded',
  ),
  theme('forest', '森', solid('#F2EFE2'), ['#1F2C20', '#2F6B47', '#FFFFFF'], 'rounded', 'rounded'),
  theme('japanese', '和', solid('#F7F2E7'), ['#2A2A2A', '#B3312D', '#FFFFFF'], 'mincho', 'square'),
  theme(
    'luxury',
    '高級感',
    solid('#14110F'),
    ['#F3E9D2', '#D4AF37', '#14110F'],
    'mincho',
    'square',
  ),
  theme(
    'nightSky',
    '夜空',
    gradient('#0B1030', '#2A2F6B'),
    ['#FFFFFF', '#FFD166', '#1A1A2E'],
    'gothic',
    'pill',
  ),
  theme(
    'future',
    '近未来',
    gradient('#05060F', '#1B1038'),
    ['#E8F7FF', '#00E5FF', '#05060F'],
    'gothic',
    'square',
  ),
];

/** 季節・行事のセット。1 年の順（docs/specs/lp-season-themes.md） */
export const LP_SEASON_THEMES: readonly LpTheme[] = [
  theme(
    'newYear',
    'お正月',
    gradient('#98121C', '#6E0C14'),
    ['#FFF6E0', '#F2C14E', '#3A0A0A'],
    'mincho',
    'rounded',
  ),
  theme(
    'valentine',
    'バレンタイン',
    gradient('#3B1A14', '#5A2A1E'),
    ['#FFEFE6', '#FF8FA8', '#3B1A14'],
    'rounded',
    'pill',
  ),
  theme(
    'sakura',
    'さくら',
    gradient('#FFF5F8', '#FFD6E3'),
    ['#431A2A', '#C2386B', '#FFFFFF'],
    'rounded',
    'pill',
  ),
  theme(
    'hydrangea',
    'あじさい',
    gradient('#EEF0FF', '#CFD3F7'),
    ['#22264F', '#5B4BB5', '#FFFFFF'],
    'rounded',
    'rounded',
  ),
  theme(
    'summerFestival',
    '夏祭り',
    gradient('#12305E', '#0B1E40'),
    ['#FFFFFF', '#FF7A4D', '#2A0E05'],
    'mincho',
    'rounded',
  ),
  theme(
    'sunflower',
    'ひまわり',
    gradient('#FFF7D1', '#FFD84A'),
    ['#332403', '#1F6B3A', '#FFFFFF'],
    'gothic',
    'pill',
  ),
  theme(
    'autumn',
    '紅葉',
    gradient('#FFF3E0', '#F7C98B'),
    ['#3B1A0A', '#B23A12', '#FFFFFF'],
    'mincho',
    'rounded',
  ),
  theme(
    'halloween',
    'ハロウィン',
    gradient('#2B1240', '#160A24'),
    ['#FFF1E0', '#FF8A1F', '#1E0D2C'],
    'rounded',
    'pill',
  ),
  theme(
    'christmas',
    'クリスマス',
    gradient('#0F4D2A', '#083018'),
    ['#FFFFFF', '#F4C542', '#1F1F1F'],
    'gothic',
    'rounded',
  ),
  theme(
    'snow',
    '雪',
    gradient('#F4FAFF', '#CFE3F5'),
    ['#14304A', '#2A5FA8', '#FFFFFF'],
    'gothic',
    'pill',
  ),
];

export const LP_THEMES: readonly LpTheme[] = [...LP_BASIC_THEMES, ...LP_SEASON_THEMES];

/** 背景の色。1 色か、上と下の 2 色 */
export function themeColors({ look: { background } }: LpTheme): string[] {
  return background.type === 'solid' ? [background.color] : [background.from, background.to];
}

/** 背景の色の CSS。2 色なら生成ページと同じ上から下へのグラデーション */
export function themeBackground(theme: LpTheme): string {
  const colors = themeColors(theme);
  return colors.length === 1 ? (colors[0] as string) : `linear-gradient(${colors.join(', ')})`;
}

/**
 * 見た目のセットの見本を付ける選択肢の value の前置き（docs/specs/look-choice-samples.md）。
 * id だけだと、ほかの質問の値（christmas など）と紛れる
 */
const SAMPLE_PREFIX = 'look-';

/** 選択肢の value が指すセット。見た目のセットの選択肢でなければ undefined */
export const sampleTheme = (value: string): LpTheme | undefined =>
  LP_THEMES.find(({ id }) => value === SAMPLE_PREFIX + id);

/** Claude に渡す、見た目のセットの一覧（選択肢の value・名前・設定の値） */
export function lookGuide(): string {
  return LP_THEMES.map(
    ({ id, name, look }) => `- ${SAMPLE_PREFIX}${id}（${name}）: ${JSON.stringify(look)}`,
  ).join('\n');
}

/** LP の色・書体・ボタンの角をまとめて変える。部品・揃え・縦の位置は変えない */
export function applyLpTheme<C extends ArConfig>(config: C, applied: LpTheme): C {
  // 小文字で書かれた同じ色を大文字に直すだけの変更を作らない（元に戻す・確定が、見た目の変わらない変更で押せてしまう）
  if (usesLpTheme(config.lp, applied)) return config;
  return { ...config, lp: { ...config.lp, ...applied.look } };
}

/** 比べるための文字列。色は大文字・小文字を区別しない */
const lookKey = ({
  background,
  textColor,
  buttonColor,
  buttonTextColor,
  font,
  buttonRadius,
}: Pick<Lp, keyof Look>): string => {
  const colors =
    background.type === 'gradient'
      ? [background.from, background.to]
      : background.type === 'solid'
        ? [background.color]
        : [];
  return [background.type, ...colors, textColor, buttonColor, buttonTextColor, font, buttonRadius]
    .join()
    .toUpperCase();
};

/** いまの LP が、このセットの見た目そのままか */
export function usesLpTheme(lp: Lp, { look }: LpTheme): boolean {
  return lookKey(lp) === lookKey(look);
}

/** 見本に直しを書き足した答えの扱い。答えに添える文とシステムプロンプトで食い違わないように、ここだけに置く（docs/specs/look-choice-samples.md の R4） */
export const LOOK_EDIT_RULE =
  '直しが書かれていなければ、見本の値のまま書き出す。直しがあれば、書かれたとおりにする。ユーザーが決めた色（直しに書いた色と、見本を選んだ後に会話で話した・編集画面で選んだ色）は変えない。そのせいで文字やボタンの文字が読めない・ボタンが背景に溶けるときだけ、残りの見本の色から必要なものを選び直し、変えたことを伝える。書き出しの結果で読みにくいと返ってきたときも同じにする（結果の直し方がユーザーの決めた色を変えるものなら、代わりに見本の色を変える）。どう選んでも読めないときは、直し続けずに、読みにくいことと代わりの色を伝える';
