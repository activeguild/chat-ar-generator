import { HEX_COLOR, type Lp, shownHeadingMark, shownLpPattern } from './config';

/** 読みやすさの目安（WCAG 2.2 の AA。小さな文字に求める明るさの比） */
const MIN_CONTRAST = 4.5;
/** 直すときに勧める色。上から順に、読みやすくなる最初の色を使う（真っ黒は、ほかで足りないときだけ） */
const SUGGESTIONS = [
  { color: '#222222', name: '濃い灰色' },
  { color: '#FFFFFF', name: '白' },
  { color: '#000000', name: '黒' },
];

/** LP の本文・箇条書き・よくある質問の不透明度（runtime/ar360.css の .intro p, .lp-list） */
export const LP_TEXT_OPACITY = 0.85;
/** LP の背景に敷く模様の濃さ（runtime/ar360.css の #lpPattern） */
export const LP_PATTERN_OPACITY = 0.1;
/** グラデーションの途中の色を見る細かさ */
const GRADIENT_STEPS = 64;

const channels = (hex: string) =>
  [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255);

/** from に to を at（0〜1）だけ混ぜた色 */
const mix = (from: readonly number[], to: readonly number[], at: number) =>
  from.map((v, i) => v + ((to[i] as number) - v) * at);

/** WCAG の相対輝度（0〜1） */
function luminanceOf(rgb: readonly number[]): number {
  const [r, g, b] = rgb.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [
    number,
    number,
    number,
  ];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * 文字の色と、下地の色（1 色か、グラデーションの上と下。模様があれば lpGrounds の 4 色まで）との明るさの比。
 * いちばん読みにくい所の値。2 色より多いときは、となり合う色の間を順に見る。
 * CSS のグラデーションは sRGB の値のまま混ぜるので、色味の違う 2 色（赤と青など）では途中が両端のどちらよりも
 * 暗くなる。両端だけでなく途中も見る。opacity は文字を薄めて出すときの不透明度
 */
export function contrast(text: string, grounds: readonly string[], opacity = 1): number {
  const color = channels(text);
  const stops = grounds.map(channels);
  const ratios = stops.flatMap((from, stop) => {
    const to = stops[stop + 1] ?? from;
    return Array.from({ length: GRADIENT_STEPS + 1 }, (_, step) => {
      const ground = mix(from, to, step / GRADIENT_STEPS);
      const [a, b] = [luminanceOf(mix(ground, color, opacity)), luminanceOf(ground)];
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    });
  });
  return Math.min(...ratios);
}

/** fix は読みやすくなる色。どの色でも足りない（中くらいの明るさの下地、上と下の色が離れたグラデーション）なら null */
export type HardToRead = { fix: { color: string; name: string } | null };

/** 文字が読みにくければ、直す色を返す。読めるときと、色の書きかけ・画像の下地で決められないときは null */
export function hardToRead(
  text: string,
  grounds: readonly string[],
  opacity = 1,
): HardToRead | null {
  if (grounds.length === 0 || ![text, ...grounds].every((c) => HEX_COLOR.test(c))) return null;
  if (contrast(text, grounds, opacity) >= MIN_CONTRAST) return null;
  const fix = SUGGESTIONS.find(({ color }) => contrast(color, grounds, opacity) >= MIN_CONTRAST);
  return { fix: fix ?? null };
}

/** 色 from に to を at（0〜1）だけ混ぜた色。下地 from に to を不透明度 at で重ねた色と同じ */
export const mixColors = (from: string, to: string, at: number) =>
  `#${mix(channels(from), channels(to), at)
    .map((v) =>
      Math.round(v * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

/**
 * LP の文字の下地の色。画像を敷く背景は、色が決まらないので空。
 * 模様があれば、模様の所の色も返す（書きかけの色があるときは、模様の色が決まらないので背景だけ）
 */
export function lpGrounds(lp: Lp): string[] {
  const { background, buttonColor } = lp;
  const grounds =
    background.type === 'solid'
      ? [background.color]
      : background.type === 'gradient'
        ? [background.from, background.to]
        : [];
  if (shownLpPattern(lp) === null || ![buttonColor, ...grounds].every((c) => HEX_COLOR.test(c))) {
    return grounds;
  }
  // 上 → 下 → 下の模様 → 上の模様の順（となり合う色の間は、どれも画面に出る色）
  return [
    ...grounds,
    ...[...grounds].reverse().map((c) => mixColors(c, buttonColor, LP_PATTERN_OPACITY)),
  ];
}

/**
 * LP の文字が背景（模様を含む）に対して読みにくいか。
 * 景色を回す背景は下地の色が決まらないので、いちばん明るい景色（白を幕で暗くした色）の上でも、いちばん暗い景色（黒）の
 * 上でも読めないときだけ、読みにくいとみなす（docs/specs/lp-turning-scenery.md の R9）
 */
export function textProblem(lp: Lp): HardToRead | null {
  const { background, textColor } = lp;
  if (background.type !== 'turningPanorama') {
    return hardToRead(textColor, lpGrounds(lp), LP_TEXT_OPACITY);
  }
  const brightest = mixColors('#FFFFFF', '#000000', background.dim);
  return (
    hardToRead(textColor, [brightest], LP_TEXT_OPACITY) &&
    hardToRead(textColor, ['#000000'], LP_TEXT_OPACITY)
  );
}

/** 文字が読みにくいのが模様のせいか（模様をやめれば、いまの文字の色で読める） */
export function patternHurts(lp: Lp): boolean {
  return textProblem(lp) !== null && textProblem({ ...lp, pattern: 'none' }) === null;
}

/** 白い光の帯が見えるボタンか。白との明るさの比がこれより小さいボタンでは、帯がボタンの色に溶ける */
const MIN_SHINE_CONTRAST = 1.3;

/** 開始ボタンの上を横切る光の帯の色（docs/specs/lp-button-motion.md の R2）。白に近いボタンでは、うすい黒にする */
export function shineColor(buttonColor: string): string {
  const pale =
    HEX_COLOR.test(buttonColor) && contrast('#FFFFFF', [buttonColor]) < MIN_SHINE_CONTRAST;
  return pale ? 'rgba(0, 0, 0, 0.16)' : 'rgba(255, 255, 255, 0.35)';
}

/** 飾りが背景に溶けない色か。赤・緑・青のどれかがこれだけ離れていれば見分けられる（黄と白は、明るさの比では測れない） */
const MIN_MARK_DISTANCE = 0.195;
/** 蛍光ペンの濃さ。上から順に、見出しが読める最初の濃さを使う。どれでも足りなければ最後のもの */
const MARKER_OPACITIES = [0.5, 0.4, 0.3, 0.2];

const blends = (color: string, ground: string) =>
  Math.max(...channels(color).map((v, i) => Math.abs(v - (channels(ground)[i] as number)))) <
  MIN_MARK_DISTANCE;

/** 見出しの飾りの色（docs/specs/lp-heading-mark.md の R3・R4）。飾りが無いときと、色の書きかけは null */
export function headingMarkColor(lp: Lp): string | null {
  const mark = shownHeadingMark(lp);
  const { buttonColor, textColor } = lp;
  const grounds = lpGrounds(lp);
  if (mark === null || ![buttonColor, textColor, ...grounds].every((c) => HEX_COLOR.test(c))) {
    return null;
  }
  const color = grounds.some((ground) => blends(buttonColor, ground)) ? textColor : buttonColor;
  if (mark !== 'marker') return color;
  // 画像の背景では下地の色が決まらないので、塗る色そのものの上で読めるかを見る
  const readable = (opacity: number) =>
    contrast(
      textColor,
      grounds.length === 0 ? [color] : grounds.map((ground) => mixColors(ground, color, opacity)),
    ) >= MIN_CONTRAST;
  const opacity = MARKER_OPACITIES.find(readable) ?? (MARKER_OPACITIES.at(-1) as number);
  return `${color}${Math.round(opacity * 255)
    .toString(16)
    .padStart(2, '0')}`;
}
