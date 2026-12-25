import { z } from 'zod';

/**
 * 画像の主な色（docs/specs/image-colors.md）。main は広い順で、share は透けている所を除いた面積の割合（%）。
 * edge は、四辺を塗りつぶしている色（透けている・いろいろな色なら無い）。
 * filled は、edge が無く、絵柄が面で埋まっているとき（カード型・丸いバッジ・写真。文字だけのロゴは当たらない）
 */
export type ImageColors = {
  main: { color: string; share: number }[];
  edge?: string;
  filled?: true;
};

const MAX_COLORS = 12;
/** 1 つの色にまとめる近さ（RGB の距離）。JPEG のばらつきより広く、白地の上の淡い色（白との差 30 ほど）より狭い */
const SAME = 24;
const MIN_SHARE = 0.01;
const EDGE_SHARE = 0.95;
const HALF_OPAQUE = 128;
/** 絵柄を囲む四角のうち、見える所の割合。丸は 78%、太い文字の並びは 50% ほど */
const FILLED_SHARE = 0.65;

const Hex = z.string().regex(/^#[0-9A-F]{6}$/);
export const ImageColorsSchema = z
  .object({
    main: z
      .array(z.object({ color: Hex, share: z.number().int().min(1).max(100) }).strict())
      .min(1)
      .max(MAX_COLORS),
    edge: Hex.optional(),
    filled: z.literal(true).optional(),
  })
  .strict();

/** 色のフォームの欄に書ける長さ。12 色と四辺の色で 500 文字ほど */
const MAX_FIELD_LENGTH = 1000;

/** 画面から送られた色を確かめる。無い・形が違うときは null（手がかりなので、画像は断らない） */
export function parseImageColors(value: unknown): ImageColors | null {
  if (typeof value !== 'string' || value.length > MAX_FIELD_LENGTH) return null;
  try {
    return ImageColorsSchema.parse(JSON.parse(value));
  } catch (error) {
    console.error('image colors rejected:', error);
    return null;
  }
}

type Point = readonly [number, number, number];
type Group = { color: Point; count: number };

const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const hex = (color: Point) =>
  `#${color.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`.toUpperCase();

/** 色を、近いものどうしでまとめて広い順に返す。代表の色は、まとめた中でいちばん広い箱の平均 */
function groupColors(points: Point[]): Group[] {
  // 先に各成分 16 段階の箱に分けて数える（画素を 1 つずつ比べると遅い）
  const bins = new Map<number, { sum: [number, number, number]; count: number }>();
  for (const [r, g, b] of points) {
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const { sum, count } = bins.get(key) ?? { sum: [0, 0, 0], count: 0 };
    bins.set(key, { sum: [sum[0] + r, sum[1] + g, sum[2] + b], count: count + 1 });
  }
  const groups: Group[] = [];
  for (const { sum, count } of [...bins.values()].sort((a, b) => b.count - a.count)) {
    const color: Point = [sum[0] / count, sum[1] / count, sum[2] / count];
    const near = groups.find((group) => distance(group.color, color) <= SAME);
    if (near === undefined) groups.push({ color, count });
    else near.count += count;
  }
  return groups.sort((a, b) => b.count - a.count);
}

/**
 * 広い順の色を MAX_COLORS 色に収める。狭い色を落とすと、グラデーションの段だけで枠が埋まって会社の色や文字の黒が
 * 消えるので、落とさずに 2 色ずつまとめる。まとめると失うものがいちばん小さい（色が近く、狭い）2 色から選ぶ
 */
function mergeDown(groups: Group[]): Group[] {
  if (groups.length <= MAX_COLORS) return groups;
  let best = { loss: Number.POSITIVE_INFINITY, into: 0, from: 0 };
  groups.forEach((a, into) => {
    groups.slice(into + 1).forEach((b, offset) => {
      const loss = ((a.count * b.count) / (a.count + b.count)) * distance(a.color, b.color) ** 2;
      if (loss < best.loss) best = { loss, into, from: into + 1 + offset };
    });
  });
  const { count: added } = groups[best.from] as Group;
  const merged = groups
    .map((group, i) => (i === best.into ? { ...group, count: group.count + added } : group))
    .filter((_, i) => i !== best.from);
  return mergeDown(merged.sort((a, b) => b.count - a.count));
}

/** RGBA の画素から主な色を数える。見える画素が無ければ null */
export function imageColors(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): ImageColors | null {
  const seen: Point[] = [];
  const border: Point[] = [];
  const box = { left: width, right: -1, top: height, bottom: -1 };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      const [r, g, b, alpha] = [...data.subarray(at, at + 4)] as [number, number, number, number];
      if (alpha < HALF_OPAQUE) continue;
      seen.push([r, g, b]);
      box.left = Math.min(box.left, x);
      box.right = Math.max(box.right, x);
      box.top = Math.min(box.top, y);
      box.bottom = y;
      if (alpha === 255 && (x === 0 || y === 0 || x === width - 1 || y === height - 1)) {
        border.push([r, g, b]);
      }
    }
  }
  const [widest, ...rest] = groupColors(seen);
  if (widest === undefined) return null;
  const wide = rest.filter((group) => group.count >= seen.length * MIN_SHARE);
  const main = mergeDown([widest, ...wide]).map(({ color, count }) => ({
    color: hex(color),
    share: Math.max(1, Math.round((count / seen.length) * 100)),
  }));
  const around = width * height - Math.max(0, width - 2) * Math.max(0, height - 2);
  const edge = groupColors(border)[0];
  if (edge !== undefined && edge.count >= around * EDGE_SHARE) {
    return { main, edge: hex(edge.color) };
  }
  const area = (box.right - box.left + 1) * (box.bottom - box.top + 1);
  return seen.length >= area * FILLED_SHARE ? { main, filled: true } : { main };
}
