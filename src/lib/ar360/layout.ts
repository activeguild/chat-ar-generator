import type { Ar360Config } from './config';

export type Placement = { azimuth: number; distance: number; height: number; scale: number };

type Layout = Ar360Config['layout'];
type ObjectSpec = Ar360Config['objects'][number];

const FRONT_WIDTH = 60;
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
      base = objects.map(() => ({
        azimuth: next() * 360,
        distance: layout.distance * (0.6 + next() * 0.8),
        height: -0.5 + next() * 2,
      }));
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
