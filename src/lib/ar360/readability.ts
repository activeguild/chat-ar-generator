import { HEX_COLOR, type Lp } from './config';

/** 読みやすさの目安（WCAG 2.2 の AA。小さな文字に求める明るさの比） */
const MIN_CONTRAST = 4.5;
/** 直すときに勧める色。上から順に、読みやすくなる最初の色を使う（真っ黒は、ほかで足りないときだけ） */
const SUGGESTIONS = [
  { color: '#222222', name: '濃い灰色' },
  { color: '#FFFFFF', name: '白' },
  { color: '#000000', name: '黒' },
];

/** WCAG の相対輝度（0〜1） */
export function luminance(hex: string): number {
  const channel = (at: number) => {
    const value = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** 文字の色と、下地の色（グラデーションは両端）との明るさの比。いちばん読みにくい所の値 */
export function contrast(text: string, grounds: readonly string[]): number {
  const t = luminance(text);
  const all = grounds.map(luminance);
  const [low, high] = [Math.min(...all), Math.max(...all)];
  // 両端の間の明るさなら、途中で文字と同じ明るさになる
  if (low <= t && t <= high) return 1;
  return t > high ? (t + 0.05) / (high + 0.05) : (low + 0.05) / (t + 0.05);
}

/** fix は読みやすくなる色。白でも黒でも足りない（グラデーションの明るさが離れすぎている）なら null */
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
