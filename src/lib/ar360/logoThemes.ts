import type { ImageColors } from '../images/imageColors';
import type { Lp } from './config';
import type { LpTheme } from './lpThemes';
import { contrast, lpGrounds, mixColors } from './readability';

/** 白・黒・灰色とみる、いちばん大きい成分と小さい成分の差 */
const GRAY_SPREAD = 40;
/** 注意書きの不透明度。いちばん薄い文字でも読めるようにする */
const FAINT_TEXT = 0.7;
const MIN_TEXT = 4.5;
const MIN_BUTTON = 3;
/** まわりを白とみる、赤・緑・青のどれも白から離れていない差。明るさでは、黄と白を見分けられない */
const NEAR_WHITE = 40;

const WHITE = '#FFFFFF';
const BLACK = '#000000';
const INK_STEPS = [0.4, 0.5, 0.6, 0.7, 0.8, 0.9];

const parts = (color: string) =>
  [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16));

function isGray(color: string): boolean {
  return Math.max(...parts(color)) - Math.min(...parts(color)) < GRAY_SPREAD;
}

/** 赤・緑・青のうち、いちばん離れた成分の差 */
const gap = (a: string, b: string) =>
  Math.max(...parts(a).map((v, i) => Math.abs(v - (parts(b)[i] as number))));

/**
 * ロゴの色から、LP の配色を作る（docs/specs/editor-logo-colors.md）。書体とボタンの角は lp のまま。
 * 白・黒・灰色だけのロゴは null。読みにくい配色は除く
 */
export function logoThemes({ main, edge }: ImageColors, lp: Lp): LpTheme[] | null {
  const [brand, ...others] = main.map(({ color }) => color).filter((color) => !isGray(color));
  if (brand === undefined) return null;
  const blend = (to: string, at: number) => mixColors(brand, to, at).toUpperCase();

  const make = (id: string, name: string, ground: string): LpTheme => {
    const background = { type: 'solid', color: ground } as const;
    const button = [brand, ...others].find((color) => contrast(color, [ground]) >= MIN_BUTTON);
    // 模様はボタンの色を重ねた色になるので、模様の上でも読める文字を選ぶ
    const readable = (text: string) => {
      const grounds = lpGrounds({ ...lp, background, buttonColor: button ?? text });
      return contrast(text, grounds, FAINT_TEXT) >= MIN_TEXT;
    };
    const inks = INK_STEPS.map((step) => blend(BLACK, step));
    const textColor = inks.find(readable) ?? WHITE;
    const buttonColor = button ?? textColor;
    const buttonTextColor =
      [WHITE, '#222222'].find((color) => contrast(color, [buttonColor]) >= MIN_TEXT) ?? BLACK;
    const { font, buttonRadius } = lp;
    return {
      id,
      name,
      look: { background, textColor, buttonColor, buttonTextColor, font, buttonRadius },
    };
  };

  const white = (ground: string) => make('logoWhite', '白地', ground);
  const pale = make('logoPale', '淡い色', blend(WHITE, 0.9));
  const deep = make('logoDeep', '濃い色', blend(BLACK, 0.75));
  // ロゴが背景に溶けるかは、色と広さだけでは決められない（白いカードと白い文字は、合う背景が逆）。
  // 確かに分かる、まわりが 1 色で塗られたロゴだけを絞り、ほかはキャンバスで見て選んでもらう
  const themes =
    edge === undefined
      ? [white(WHITE), pale, deep]
      : paintedWhite(edge)
        ? [white(edge)]
        : [white(WHITE), pale, make('logoGround', 'ロゴの地', edge)];
  return themes.filter(
    ({ look }) => contrast(look.textColor, lpGrounds({ ...lp, ...look }), FAINT_TEXT) >= MIN_TEXT,
  );
}

/** ロゴのまわりが、白か白に近い色で塗られているか */
export const paintedWhite = (edge: string | undefined) =>
  edge !== undefined && gap(WHITE, edge) < NEAR_WHITE;
