import { HEX_COLOR, type Lp } from './config';

/** 読みやすさの目安（WCAG 2.2 の AA。小さな文字に求める明るさの比） */
const MIN_CONTRAST = 4.5;
/** 直すときに勧める色。上から順に、読みやすくなる最初の色を使う（真っ黒は、ほかで足りないときだけ） */
const SUGGESTIONS = [
  { color: '#222222', name: '濃い灰色' },
  { color: '#FFFFFF', name: '白' },
  { color: '#000000', name: '黒' },
];

/** グラデーションの途中の色を見る細かさ */
const GRADIENT_STEPS = 64;

const channels = (hex: string) =>
  [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255);

function luminanceOf(rgb: readonly number[]): number {
  const [r, g, b] = rgb.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [
    number,
    number,
    number,
  ];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG の相対輝度（0〜1） */
export const luminance = (hex: string) => luminanceOf(channels(hex));

/**
 * 下地に出てくる明るさ。CSS のグラデーションは sRGB の値のまま混ぜるので、色味の違う 2 色（赤と青など）では
 * 途中が両端のどちらよりも暗くなる。両端だけでなく途中も見る
 */
function groundLuminances(grounds: readonly string[]): number[] {
  const from = channels(grounds[0] as string);
  const to = channels(grounds.at(-1) as string);
  return Array.from({ length: GRADIENT_STEPS + 1 }, (_, step) => {
    const at = step / GRADIENT_STEPS;
    return luminanceOf(from.map((v, i) => v + ((to[i] as number) - v) * at));
  });
}

/** 文字の色と、下地の色（1 色か、グラデーションの上と下）との明るさの比。いちばん読みにくい所の値 */
export function contrast(text: string, grounds: readonly string[]): number {
  const t = luminance(text);
  const all = groundLuminances(grounds);
  const [low, high] = [Math.min(...all), Math.max(...all)];
  // 下地の明るさの幅に入っていれば、どこかで文字と同じ明るさになる
  if (low <= t && t <= high) return 1;
  return t > high ? (t + 0.05) / (high + 0.05) : (low + 0.05) / (t + 0.05);
}

/** fix は読みやすくなる色。白でも黒でも足りない（グラデーションの色が離れすぎている）なら null */
export type HardToRead = { fix: { color: string; name: string } | null };

/** 文字が読みにくければ、直す色を返す。読めるときと、色の書きかけ・画像の下地で決められないときは null */
export function hardToRead(text: string, grounds: readonly string[]): HardToRead | null {
  if (grounds.length === 0 || ![text, ...grounds].every((c) => HEX_COLOR.test(c))) return null;
  if (contrast(text, grounds) >= MIN_CONTRAST) return null;
  const fix = SUGGESTIONS.find(({ color }) => contrast(color, grounds) >= MIN_CONTRAST);
  return { fix: fix ?? null };
}

/** LP の文字の下地の色。画像を敷く背景は、色が決まらないので空 */
export function lpGrounds({ background }: Lp): string[] {
  if (background.type === 'solid') return [background.color];
  if (background.type === 'gradient') return [background.from, background.to];
  return [];
}
