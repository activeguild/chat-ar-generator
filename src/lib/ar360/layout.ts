import type { Ar360Config } from './config';

export type Placement = { azimuth: number; distance: number; height: number; scale: number };

type Layout = Ar360Config['layout'];
type ObjectSpec = Ar360Config['objects'][number];

const FRONT_WIDTH = 60;
// 見上げると形が自分のラベルに重なるので、上の端は距離 5 m の 1.5 m から、1.5 m の 0 m まで近いほど下げる。
// 下の端をこれより下げると、距離 1 m で 1 つ目が画面の下に外れる（学び 2026-12-22-high-object-covers-own-label.md）
const SPIRAL_BOTTOM = -0.5;
const SPIRAL_TOP = 1.5;
const SPIRAL_FLAT_DISTANCE = 1.5;
const SPIRAL_FULL_DISTANCE = 5;
const MANUAL_FALLBACK_DISTANCE = 5;

const wrap = (deg: number) => ((deg % 360) + 360) % 360;

// 生成ページを開き直しても同じ配置になるよう、種から決まる乱数（mulberry32）を使う
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function spread(count: number, width: number): number[] {
  if (count === 1) return [0];
  return Array.from({ length: count }, (_, i) => wrap(-width / 2 + (i * width) / (count - 1)));
}

// 置いた方角から minGap 未満の範囲を除いた「空いている方角」の中で、u（0〜1）の位置を返す。
// 置ける幅の合計は 360 − 置いた数 × 2 × minGap なので、minGap = 180 ÷ 個数 なら最後の 1 個まで必ず空きがある
export function pickFreeAzimuth(placed: number[], minGap: number, u: number): number {
  const sorted = [...placed].sort((a, b) => a - b);
  const segments = sorted
    .map((a, i) => {
      const b = sorted[i + 1] ?? (sorted[0] as number) + 360;
      return { start: a + minGap, length: b - a - 2 * minGap };
    })
    .filter((s) => s.length > 0);
  if (segments.length === 0) return u * 360;
  let t = u * segments.reduce((sum, s) => sum + s.length, 0);
  let chosen = segments[0] as (typeof segments)[number];
  for (const s of segments) {
    chosen = s;
    if (t < s.length) break;
    t -= s.length;
  }
  return wrap(chosen.start + Math.min(t, chosen.length));
}

function spiralHeight(index: number, count: number, distance: number): number {
  if (count === 1) return 0;
  const near = (distance - SPIRAL_FLAT_DISTANCE) / (SPIRAL_FULL_DISTANCE - SPIRAL_FLAT_DISTANCE);
  const top = SPIRAL_TOP * Math.min(1, Math.max(0, near));
  const height = SPIRAL_BOTTOM + (index * (top - SPIRAL_BOTTOM)) / (count - 1);
  return Math.round(height * 100) / 100;
}

/** 配置の型とオブジェクトごとの上書きから、各オブジェクトの位置（方角は正面 0・右回りの度）を決める */
export function placeObjects(objects: ObjectSpec[], layout: Layout): Placement[] {
  const n = objects.length;
  let base: Omit<Placement, 'scale'>[];
  switch (layout.type) {
    case 'ring':
      base = objects.map((_, i) => ({
        azimuth: (i * 360) / n,
        distance: layout.distance,
        height: 0,
      }));
      break;
    case 'arc':
    case 'front': {
      const width = layout.type === 'arc' ? layout.width : FRONT_WIDTH;
      base = spread(n, width).map((azimuth) => ({ azimuth, distance: layout.distance, height: 0 }));
      break;
    }
    case 'scatter': {
      const next = random(layout.seed);
      const placed: number[] = [];
      base = objects.map(() => {
        const azimuth = pickFreeAzimuth(placed, 180 / n, next());
        placed.push(azimuth);
        return {
          azimuth,
          distance: layout.distance * (0.6 + next() * 0.8),
          height: -0.5 + next() * 2,
        };
      });
      break;
    }
    case 'spiral':
      base = objects.map((_, i) => ({
        azimuth: (i * 360) / n,
        distance: layout.distance,
        height: spiralHeight(i, n, layout.distance),
      }));
      break;
    case 'manual':
      base = objects.map((o) => ({
        azimuth: o.azimuth ?? 0,
        distance: o.distance ?? MANUAL_FALLBACK_DISTANCE,
        height: 0,
      }));
      break;
  }
  return base.map((p, i) => {
    const o = objects[i] as ObjectSpec;
    return { ...p, height: o.height ?? p.height, scale: o.scale ?? 1 };
  });
}

/**
 * 並べ方を変えるとき、オブジェクトごとの高さを外すか。「個別に指定」にすると全部の物に高さが入り
 * （editing.ts の toManual）、残すと型を選んでも前の並びの段差が残る。「らせん」は高さで形を作るのでいつも外す
 */
export function resetsHeights(from: Layout['type'], to: Layout['type']): boolean {
  if (to === 'manual' || from === to) return false;
  return from === 'manual' || to === 'spiral';
}

export function withoutHeights(objects: ObjectSpec[]): ObjectSpec[] {
  return objects.map(({ height: _, ...rest }) => rest);
}
