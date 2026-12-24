import type { Rgba } from './decodeImage';

/** main は主な色（広い順に 1〜4 色）、edge は四辺を塗りつぶしている色（docs/specs/image-colors.md） */
export type ImageColors = { main: string[]; edge?: string };

type Point = readonly [number, number, number];
type Group = { color: Point; count: number };

const MAX_COLORS = 4;
/** 見る画素の数の目安。大きな画像は、縦横とも同じ間隔で飛ばして見る */
const SAMPLES = 40_000;
/** 1 つの色にまとめる近さ（RGB の距離） */
const SAME = 48;
const MIN_SHARE = 0.01;
/** 2 色の間の色を、縁の中間の色とみなす広さの上限と、2 色を結ぶ線からの近さ */
const BLEND_SHARE = 0.1;
const BLEND_NEAR = 32;
const EDGE_SHARE = 0.95;

const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const hex = (color: Point) =>
  `#${color.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`.toUpperCase();

/** 色を、近いものどうしでまとめて広い順に返す */
function groupColors(points: Point[]): Group[] {
  // 先に各成分 16 段階の箱に分けて数え、広い箱から順にまとめる（画素を 1 つずつ比べると遅い）
  const bins = new Map<number, [number, number, number, number]>();
  for (const [r, g, b] of points) {
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const bin = bins.get(key) ?? [0, 0, 0, 0];
    bins.set(key, [bin[0] + r, bin[1] + g, bin[2] + b, bin[3] + 1]);
  }
  const sorted = [...bins.values()]
    .map(([r, g, b, count]): Group => ({ color: [r / count, g / count, b / count], count }))
    .sort((a, b) => b.count - a.count);
  const groups: Group[] = [];
  for (const { color, count } of sorted) {
    const near = groups.find((group) => distance(group.color, color) < SAME);
    // まとめても色は平均しない（写真の濃淡でずれていくのを避け、いちばん広い箱の色を使う）
    if (near === undefined) groups.push({ color, count });
    else near.count += count;
  }
  return groups.sort((a, b) => b.count - a.count);
}

/** 点 p と、a と b を結ぶ線分との距離 */
function distanceToSegment(p: Point, a: Point, b: Point): number {
  const ab = b.map((v, i) => v - (a[i] as number));
  const ap = p.map((v, i) => v - (a[i] as number));
  const dot = (u: number[], v: number[]) => u.reduce((sum, x, i) => sum + x * (v[i] as number), 0);
  const at = Math.max(0, Math.min(1, dot(ap, ab) / dot(ab, ab)));
  return distance(p, a.map((v, i) => v + (ab[i] as number) * at) as unknown as Point);
}

/** もっと広い 2 色の間の色か（文字や線の縁でできる中間の色） */
function isBlend({ color }: Group, wider: Group[]): boolean {
  return wider.some((a, i) =>
    wider.slice(i + 1).some((b) => distanceToSegment(color, a.color, b.color) < BLEND_NEAR),
  );
}

function pixel({ width, data }: Rgba, x: number, y: number): { color: Point; alpha: number } {
  const [r, g, b, alpha] = data.subarray((y * width + x) * 4) as unknown as [
    number,
    number,
    number,
    number,
  ];
  return { color: [r, g, b], alpha };
}

/** 四辺が透けていない同じ色で塗られていれば、その色 */
function edgeColor(image: Rgba): string | undefined {
  const { width, height } = image;
  const pixels = [
    ...Array.from({ length: width }, (_, x) => [pixel(image, x, 0), pixel(image, x, height - 1)]),
    ...Array.from({ length: height }, (_, y) => [pixel(image, 0, y), pixel(image, width - 1, y)]),
  ].flat();
  const solid = pixels.filter(({ alpha }) => alpha === 255).map(({ color }) => color);
  const [widest] = groupColors(solid);
  return widest !== undefined && widest.count >= pixels.length * EDGE_SHARE
    ? hex(widest.color)
    : undefined;
}

/** 画像の主な色と、四辺を塗りつぶしている色。全部透明なら null */
export function imageColors(image: Rgba): ImageColors | null {
  const { width, height } = image;
  const step = Math.max(1, Math.floor(Math.sqrt((width * height) / SAMPLES)));
  const points: Point[] = [];
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const { color, alpha } = pixel(image, x, y);
      if (alpha >= 128) points.push(color);
    }
  }
  if (points.length === 0) return null;
  const groups = groupColors(points);
  const main = groups.filter((group, i) => {
    const share = group.count / points.length;
    // 1% を超える色が無い絵（細かい色の集まり）でも、いちばん広い色は伝える
    if (i === 0) return true;
    return share >= MIN_SHARE && (share >= BLEND_SHARE || !isBlend(group, groups.slice(0, i)));
  });
  const edge = edgeColor(image);
  return {
    main: main.slice(0, MAX_COLORS).map(({ color }) => hex(color)),
    ...(edge !== undefined && { edge }),
  };
}
