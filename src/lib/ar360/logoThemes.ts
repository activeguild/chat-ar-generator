import type { ImageColors } from '../images/imageColors';
import type { Lp } from './config';
import { type LpTheme, themeColors } from './lpThemes';
import { contrast, lpGrounds, mixColors } from './readability';

/** 白・黒・灰色とみる、いちばん大きい成分と小さい成分の差 */
const GRAY_SPREAD = 40;
/** 注意書きの不透明度。いちばん薄い文字でも読めるようにする */
const FAINT_TEXT = 0.7;
const MIN_TEXT = 4.5;
const MIN_BUTTON = 3;
/**
 * ロゴの色が背景と見分けられる明るさの比と、赤・緑・青のどれかの差（0〜255）。どちらかを満たせばよい
 * （黄と白は、明るさは近いが見分けられる）
 */
const MIN_LOGO = 1.5;
const MIN_LOGO_SPREAD = 102;
/** 見分けられる色が占める面積の割合 */
const MIN_LOGO_SHARE = 0.7;
/** 面で埋まったロゴを濃い背景に置ける、白い所の割合の上限。これより広いと、白い面が浮く */
const MAX_WHITE_SHARE = 0.3;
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

const stands = (color: string, ground: string) =>
  contrast(color, [ground]) >= MIN_LOGO || gap(color, ground) >= MIN_LOGO_SPREAD;

/**
 * ロゴの色から、LP の配色を作る（docs/specs/editor-logo-colors.md）。書体とボタンの角は lp のまま。
 * 白・黒・灰色だけのロゴは null。読みにくい・ロゴが溶ける配色は除くので、空のこともある
 */
export function logoThemes({ main, edge, filled }: ImageColors, lp: Lp): LpTheme[] | null {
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
  const share = (colors: ImageColors['main']) => colors.reduce((sum, c) => sum + c.share, 0);
  const whites = share(main.filter(({ color }) => paintedWhite(color)));
  /** ロゴの色が、この背景の上で見えるか。面で埋まったロゴの白は面の中の色なので、背景に溶けてもよい */
  const shows = (theme: LpTheme) => {
    const ground = themeColors(theme)[0] as string;
    const own = filled ? main.filter(({ color }) => !paintedWhite(color)) : main;
    return share(own.filter(({ color }) => stands(color, ground))) >= share(own) * MIN_LOGO_SHARE;
  };
  // 白い面は、白地にだけなじむ
  const face = edge ?? (filled && main[0]?.color);
  const candidates = () => {
    if (face && paintedWhite(face)) return [white(face)];
    if (edge !== undefined) return [white(WHITE), pale, make('logoGround', 'ロゴの地', edge)];
    const deep = make('logoDeep', '濃い色', blend(BLACK, 0.75));
    const floats = filled && whites > share(main) * MAX_WHITE_SHARE;
    return [white(WHITE), pale, ...(floats ? [] : [deep])].filter(shows);
  };
  return candidates().filter(
    ({ look }) => contrast(look.textColor, lpGrounds({ ...lp, ...look }), FAINT_TEXT) >= MIN_TEXT,
  );
}

/** ロゴのまわりなどの色が、白か白に近い色か */
export const paintedWhite = (edge: string | undefined) =>
  edge !== undefined && gap(WHITE, edge) < NEAR_WHITE;
