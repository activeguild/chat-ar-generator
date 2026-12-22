import type { Ar360Config } from './config';

export type Placement = { azimuth: number; distance: number; height: number; scale: number };

type Layout = Ar360Config['layout'];
type ObjectSpec = Ar360Config['objects'][number];

const FRONT_WIDTH = 60;
// 棚（決定 211）: 1 段の個数、隣との間（m。弦の長さ。回る物の幅およそ 1.3 m とラベルの幅 1.3 m が隣と重ならない）、
// 段の間（m。下の段のラベルの上端（物の中心から 1.25 m）が、上の段のいちばん大きい形（回ると半径 0.65 m）に、
// 上下の揺れ（±0.15 m。物ごとに位相が違う）を足しても重ならない）、段が 1 つ増えるごとに全体を上げる高さ（m。下の段が床に沈まない）
const SHELF_COLUMNS = 4;
const SHELF_SPACING = 1.6;
const SHELF_ROW_HEIGHT = 2.3;
const SHELF_LIFT = 0.35;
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
    case 'shelf': {
      const rows = Math.ceil(n / SHELF_COLUMNS);
      base = objects.map((_, i) => {
        const row = Math.floor(i / SHELF_COLUMNS);
        const inRow = Math.min(SHELF_COLUMNS, n - row * SHELF_COLUMNS);
        // 同じ距離の弧に置く（平らな棚にすると、近い内側の列のラベルが大きく写り、距離が近いときに隣へ重なる）。
        // 隣との弦が SHELF_SPACING になる方角の間隔。距離は 1 m 以上なので asin の中は 1 未満。
        // 4 個で一周に等間隔（90 度）より広げると、両端が背中側で近づいて重なるので、90 度までにする（距離 1.13 m 未満）
        const gap = Math.min(Math.PI / 2, 2 * Math.asin(SHELF_SPACING / 2 / layout.distance));
        const column = (i % SHELF_COLUMNS) - (inRow - 1) / 2;
        // 0.1 m 単位の整数で計算してから丸める（2.3 − 0.35 を小数で計算すると 1.9499… になり、1.9 に丸まる）
        const tenths = (rows - 1 - row) * SHELF_ROW_HEIGHT * 10 - (rows - 1) * SHELF_LIFT * 10;
        return {
          azimuth: wrap((column * gap * 180) / Math.PI),
          distance: layout.distance,
          height: Math.round(tenths) / 10,
        };
      });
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
