import type { ArConfig } from '../ar/config';
import type { Lp } from './config';

type Look = Pick<Lp, 'textColor' | 'buttonColor' | 'buttonTextColor' | 'font' | 'buttonRadius'> & {
  background: Extract<Lp['background'], { type: 'solid' | 'gradient' }>;
};

/** LP の見た目をまとめて変えるセット（docs/specs/editor-lp-theme.md） */
export type LpTheme = { name: string; look: Look };

const solid = (color: string) => ({ type: 'solid', color }) as const;
const gradient = (from: string, to: string) => ({ type: 'gradient', from, to }) as const;

type Colors = [text: string, button: string, buttonText: string];

const theme = (
  name: string,
  background: Look['background'],
  [textColor, buttonColor, buttonTextColor]: Colors,
  font: Lp['font'],
  buttonRadius: Lp['buttonRadius'],
): LpTheme => ({
  name,
  look: { background, textColor, buttonColor, buttonTextColor, font, buttonRadius },
});

export const LP_THEMES: readonly LpTheme[] = [
  theme('シンプル', solid('#FFFFFF'), ['#222222', '#222222', '#FFFFFF'], 'gothic', 'square'),
  theme(
    'ポップ',
    gradient('#FFE45C', '#FFB3C7'),
    ['#2A123D', '#C2185B', '#FFFFFF'],
    'rounded',
    'pill',
  ),
  theme(
    'さくら',
    gradient('#FFF5F8', '#FFD6E3'),
    ['#431A2A', '#C2386B', '#FFFFFF'],
    'rounded',
    'pill',
  ),
  theme(
    '海',
    gradient('#E3F7FB', '#9BE3E8'),
    ['#042534', '#0A5C99', '#FFFFFF'],
    'gothic',
    'rounded',
  ),
  theme('森', solid('#F2EFE2'), ['#1F2C20', '#2F6B47', '#FFFFFF'], 'rounded', 'rounded'),
  theme('和', solid('#F7F2E7'), ['#2A2A2A', '#B3312D', '#FFFFFF'], 'mincho', 'square'),
  theme('高級感', solid('#14110F'), ['#F3E9D2', '#D4AF37', '#14110F'], 'mincho', 'square'),
  theme(
    '夜空',
    gradient('#0B1030', '#2A2F6B'),
    ['#FFFFFF', '#FFD166', '#1A1A2E'],
    'gothic',
    'pill',
  ),
  theme(
    'クリスマス',
    gradient('#0F4D2A', '#083018'),
    ['#FFFFFF', '#F4C542', '#1F1F1F'],
    'gothic',
    'rounded',
  ),
  theme(
    '近未来',
    gradient('#05060F', '#1B1038'),
    ['#E8F7FF', '#00E5FF', '#05060F'],
    'gothic',
    'square',
  ),
];

/** 背景の色。1 色か、上と下の 2 色 */
export function themeColors({ look: { background } }: LpTheme): string[] {
  return background.type === 'solid' ? [background.color] : [background.from, background.to];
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
