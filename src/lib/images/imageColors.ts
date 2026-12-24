import type { Rgba } from './decodeImage';

/** main は主な色（広い順に 1〜4 色）、edge は四辺を塗りつぶしている色（docs/specs/image-colors.md） */
export type ImageColors = { main: string[]; edge?: string };

type Point = readonly [number, number, number];
/** flat は、上下左右も同じ色の画素か（1〜2 画素の幅の縁では false） */
type Sample = { color: Point; flat: boolean };
type Group = { color: Point; count: number; flat: number };

const MAX_COLORS = 4;
/** 見る画素の数の目安。大きな画像は、同じ大きさのマスに分け、マスごとに 1 つ見る */
const SAMPLES = 40_000;
/** 1 つの色にまとめる近さ（RGB の距離） */
const SAME = 40;
/** 四辺の色を同じとみなす近さ。違いが見えるグラデーションを「塗られている」としない */
const EDGE_SAME = 16;
const MIN_SHARE = 0.01;
/** 2 色の間の色を、縁の中間の色とみなす広さの上限・面の中の画素の割合の上限・2 色を結ぶ線からの近さ */
const BLEND_SHARE = 0.1;
const BLEND_FLAT = 0.5;
const BLEND_NEAR = 32;
const EDGE_SHARE = 0.95;

const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const hex = (color: Point) =>
  `#${color.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`.toUpperCase();

/** 色を、近いものどうしでまとめて広い順に返す */
function groupColors(samples: Sample[]): Group[] {
  // 先に各成分 16 段階の箱に分けて数え、広い箱から順にまとめる（画素を 1 つずつ比べると遅い）
  const bins = new Map<number, [number, number, number, number, number]>();
  for (const {
    color: [r, g, b],
    flat,
  } of samples) {
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const bin = bins.get(key) ?? [0, 0, 0, 0, 0];
    bins.set(key, [bin[0] + r, bin[1] + g, bin[2] + b, bin[3] + 1, bin[4] + Number(flat)]);
  }
  const sorted = [...bins.values()]
    .map(
      ([r, g, b, count, flat]): Group => ({
        color: [r / count, g / count, b / count],
        count,
        flat,
      }),
    )
    .sort((a, b) => b.count - a.count);
  const groups: Group[] = [];
  for (const { color, count, flat } of sorted) {
    const near = groups.find((group) => distance(group.color, color) < SAME);
    // まとめても色は平均しない（写真の濃淡でずれていくのを避け、いちばん広い箱の色を使う）
    if (near === undefined) groups.push({ color, count, flat });
    else {
      near.count += count;
      near.flat += flat;
    }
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

/** もっと広い 2 色を結ぶ線からの距離。0 に近いほど、縁や影でできた中間の色らしい */
function distanceFromBlend({ color }: Group, wider: Group[]): number {
  const distances = wider.flatMap((a, i) =>
    wider.slice(i + 1).map((b) => distanceToSegment(color, a.color, b.color)),
  );
  return Math.min(Number.POSITIVE_INFINITY, ...distances);
}

/**
 * 主な色を広い順に 4 色まで選ぶ。中間の色で 1〜2 画素の幅のものは縁とみなして除く。
 * それより太いものは、影ともロゴの色（紺・茶など）とも決められないので残し、4 色に入りきらないときだけ、
 * はっきりした色より後に回す（影の灰色が何段階も並んで、狭いロゴの色を押し出すのを避ける）
 */
function mainColors(groups: Group[], total: number): Group[] {
  const candidates = groups.flatMap((group, i) => {
    const share = group.count / total;
    // 1% を超える色が無い絵（細かい色の集まり）でも、いちばん広い色は伝える
    if (i > 0 && share < MIN_SHARE) return [];
    const apart = share >= BLEND_SHARE ? BLEND_NEAR : distanceFromBlend(group, groups.slice(0, i));
    if (apart < BLEND_NEAR && group.flat < group.count * BLEND_FLAT) return [];
    return [{ group, apart: Math.min(BLEND_NEAR, apart) }];
  });
  // sort は同じ値の順を保つので、中間でない色どうしは広い順のまま
  const chosen = [...candidates].sort((a, b) => b.apart - a.apart).slice(0, MAX_COLORS);
  return candidates.filter((candidate) => chosen.includes(candidate)).map(({ group }) => group);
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

/** 上下左右も同じ色か。画像の外は同じ色とみなす */
function isFlat(image: Rgba, x: number, y: number, color: Point): boolean {
  const around = [
    [Math.max(0, x - 1), y],
    [Math.min(image.width - 1, x + 1), y],
    [x, Math.max(0, y - 1)],
    [x, Math.min(image.height - 1, y + 1)],
  ] as const;
  return around.every(([nx, ny]) => {
    const next = pixel(image, nx, ny);
    return next.alpha >= 128 && distance(next.color, color) < SAME;
  });
}

/** 四辺が透けていない同じ色で塗られていれば、その色 */
function edgeColor(image: Rgba): string | undefined {
  const { width, height } = image;
  const pixels = [
    ...Array.from({ length: width }, (_, x) => [pixel(image, x, 0), pixel(image, x, height - 1)]),
    ...Array.from({ length: height }, (_, y) => [pixel(image, 0, y), pixel(image, width - 1, y)]),
  ].flat();
  const solid = pixels.filter(({ alpha }) => alpha === 255);
  const [widest] = groupColors(solid.map(({ color }) => ({ color, flat: true })));
  if (widest === undefined) return undefined;
  const same = solid.filter(({ color }) => distance(color, widest.color) < EDGE_SAME).length;
  return same >= pixels.length * EDGE_SHARE ? hex(widest.color) : undefined;
}

/** 画像の主な色と、四辺を塗りつぶしている色。全部透明なら null */
export function imageColors(image: Rgba): ImageColors | null {
  const { width, height } = image;
  const step = Math.max(1, Math.floor(Math.sqrt((width * height) / SAMPLES)));
  const samples: Sample[] = [];
  // 見る位置をマスの中で散らす。そろえると、しまや網点の周期と重なったときに広い色を丸ごと見落とす
  let seed = 1;
  const scatter = () => {
    seed = (seed * 48271) % 2147483647;
    return seed % step;
  };
  for (let top = 0; top < height; top += step) {
    for (let left = 0; left < width; left += step) {
      const x = Math.min(width - 1, left + scatter());
      const y = Math.min(height - 1, top + scatter());
      const { color, alpha } = pixel(image, x, y);
      if (alpha >= 128) samples.push({ color, flat: isFlat(image, x, y, color) });
    }
  }
  if (samples.length === 0) return null;
  const main = mainColors(groupColors(samples), samples.length);
  const edge = edgeColor(image);
  return {
    main: main.map(({ color }) => hex(color)),
    ...(edge !== undefined && { edge }),
  };
}
