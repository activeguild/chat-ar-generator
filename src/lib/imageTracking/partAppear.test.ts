import { describe, expect, it } from 'vitest';
import { appearPose, appearSeconds } from '../../../runtime/part-appear.js';

const RIGHT = Math.PI / 2;
const REST = { opacity: 1, scale: 1, raise: 1, turn: 0, lean: 0, y: 0, z: 0 };
const board = { angle: RIGHT, height: 0.4, solid: null };
const flat = { angle: 0, height: 0.4, solid: null };
/** 立体。平たいハートは厚みが薄く、球は立った姿の中心（0.1）より厚みの半分（0.2）が大きい */
const heart = {
  angle: RIGHT,
  height: 0.4,
  solid: { center: 0.1, halfHeight: 0.18, halfDepth: 0.03 },
};
const ball = { angle: RIGHT, height: 0.4, solid: { center: 0.1, halfHeight: 0.2, halfDepth: 0.2 } };
/** 画像に載っている箱（下の端が 0） */
const gift = {
  angle: RIGHT,
  height: 0.4,
  solid: { center: 0.2, halfHeight: 0.2, halfDepth: 0.16 },
};

/** 部品の下の端・中心・上の端が、登場の途中でどこにあるか（y は画像の上、z は画像から手前） */
function points(seconds: number, place: typeof board) {
  const { lean, y, z } = appearPose('stand', seconds, place);
  const half = place.height / 2;
  const lift = half * Math.sin(place.angle);
  return [-1, 0, 1].map((edge) => {
    const at = [
      edge * half * Math.cos(place.angle),
      lift + edge * half * Math.sin(place.angle),
    ] as const;
    return {
      y: y + at[0] * Math.cos(lean) - at[1] * Math.sin(lean),
      z: z + at[0] * Math.sin(lean) + at[1] * Math.cos(lean),
    };
  });
}
/** 立体の中心が、登場の途中でどこにあるか */
function centerOf(seconds: number, place: typeof heart) {
  const { lean, y, z } = appearPose('stand', seconds, place);
  const { center } = place.solid;
  return { y: y - center * Math.sin(lean), z: z + center * Math.cos(lean) };
}
const seconds = (appear: string, from = 0) =>
  Array.from({ length: 91 }, (_, i) => from + (i / 90) * (appearSeconds(appear) - from));

describe('登場の長さ（part-appear.md の R3）', () => {
  it.each([
    ['instant', 0.6],
    ['fade', 0.6],
    ['pop', 0.6],
    ['stand', 0.9],
    ['drop', 0.9],
    ['spin', 0.9],
  ])('%s は %f 秒で終わる', (appear, length) => {
    expect(appearSeconds(appear)).toBe(length);
  });

  it.each(['instant', 'fade', 'pop', 'stand', 'drop', 'spin'])(
    '%s は、終わった後ちょうど設定した姿になる',
    (appear) => {
      for (const place of [board, flat, heart, ball, gift]) {
        expect(appearPose(appear, appearSeconds(appear), place)).toEqual(REST);
        expect(appearPose(appear, Number.POSITIVE_INFINITY, place)).toEqual(REST);
      }
    },
  );
});

describe('いままでの登場の仕方は変わらない（R4）', () => {
  it('すぐ出る は、始めから設定した姿', () => {
    expect(appearPose('instant', 0, board)).toEqual(REST);
  });

  it('ふわっと出る は、同じ速さで濃くなる', () => {
    expect(appearPose('fade', 0, board)).toEqual({ ...REST, opacity: 0 });
    expect(appearPose('fade', 0.3, board)).toEqual({ ...REST, opacity: 0.5 });
  });

  it('飛び出す は、画像の面から大きくなりながら浮き、途中で少し大きくなりすぎる', () => {
    expect(appearPose('pop', 0, board)).toEqual({ ...REST, scale: 0.001, raise: 0 });
    const half = appearPose('pop', 0.3, board);
    expect(half.raise).toBeCloseTo(0.5, 5);
    expect(half.scale).toBeCloseTo(1.0875, 5);
  });
});

describe('起き上がる（R1）', () => {
  it('立てた板は、画像に寝た姿から始まり、下の端を動かさずに起きる', () => {
    const [bottom, , top] = points(0, board);
    expect(bottom?.y).toBeCloseTo(0, 5);
    expect(top?.y).toBeCloseTo(0.4, 5);
    expect(top?.z).toBeCloseTo(0, 5);
    for (const s of seconds('stand')) {
      const at = points(s, board)[0];
      expect(at?.y).toBeCloseTo(0, 5);
      expect(at?.z).toBeCloseTo(0, 5);
    }
  });

  it('斜め（30 度）の板も、寝た姿から始まって下の端が動かない', () => {
    const place = { ...board, angle: Math.PI / 6 };
    for (const p of points(0, place)) expect(p.z).toBeCloseTo(0, 5);
    const rest = points(0.9, place)[0];
    for (const s of seconds('stand')) {
      expect(points(s, place)[0]?.y).toBeCloseTo(rest?.y as number, 5);
      expect(points(s, place)[0]?.z).toBeCloseTo(0, 5);
    }
  });

  it('立てた板は、設定した向きを少しだけ行き過ぎてから戻る（5 度まで）', () => {
    const leans = seconds('stand').map((s) => appearPose('stand', s, board).lean);
    expect(leans[0]).toBeCloseTo(-RIGHT, 5);
    expect(Math.max(...leans)).toBeGreaterThan(0);
    expect(Math.max(...leans)).toBeLessThan(Math.PI / 36);
  });

  it('平たい形は、画像に載って寝た姿から、その場で中心を軸に起きる', () => {
    expect(appearPose('stand', 0, heart).lean).toBeCloseTo(-RIGHT, 5);
    expect(centerOf(0, heart).z).toBeCloseTo(0.03, 5);
    expect(centerOf(0.9, heart).z).toBeCloseTo(0.1, 5);
    for (const s of seconds('stand')) {
      expect(centerOf(s, heart).y).toBeCloseTo(0, 5);
      expect(centerOf(s, heart).z).toBeGreaterThan(0.029);
      expect(centerOf(s, heart).z).toBeLessThan(0.1001);
    }
    const heights = seconds('stand').map((s) => centerOf(s, heart).z);
    heights.slice(1).forEach((z, i) => {
      // 行き過ぎて戻る間の下がりは、目に見えない大きさまで
      expect(z).toBeGreaterThan((heights[i] as number) - 0.0005);
    });
  });

  it('画像に載った箱は、起きる途中でいちばん低い角が画像に沈まず、浮きもしない', () => {
    expect(centerOf(0, gift).z).toBeCloseTo(0.16, 5);
    for (const s of seconds('stand')) {
      const { lean } = appearPose('stand', s, gift);
      const reach = 0.2 * Math.cos(lean) + 0.16 * Math.abs(Math.sin(lean));
      expect(centerOf(s, gift).z - reach).toBeCloseTo(0, 5);
      expect(centerOf(s, gift).y).toBeCloseTo(0, 5);
    }
  });

  it('厚みのある形（球など）は、中心の高さを変えずに起きる（浮いた所から沈まない）', () => {
    for (const s of seconds('stand')) {
      expect(centerOf(s, ball).y).toBeCloseTo(0, 5);
      expect(centerOf(s, ball).z).toBeCloseTo(0.1, 5);
    }
  });

  it('画像に貼った板（傾き 0）は動かず、ふわっと出る', () => {
    expect(appearPose('stand', 0, flat)).toMatchObject({ opacity: 0, scale: 1, raise: 1 });
    for (const s of seconds('stand')) {
      const { lean, y, z } = appearPose('stand', s, flat);
      for (const v of [lean, y, z]) expect(v).toBeCloseTo(0, 5);
    }
  });

  it('大きさがまだ決まらない（画像を読んでいる）間も、数でない値を返さない', () => {
    const pose = appearPose('stand', 0.2, { ...board, height: undefined });
    for (const v of Object.values(pose)) expect(Number.isFinite(v)).toBe(true);
  });
});

describe('手前から落ちてくる（R1）', () => {
  it('画像の幅の 0.8 倍だけ手前から落ち、0.54 秒で一度着き、少し弾んで止まる', () => {
    expect(appearPose('drop', 0, board).z).toBeCloseTo(0.8, 5);
    expect(appearPose('drop', 0.27, board).z).toBeCloseTo(0.6, 5);
    expect(appearPose('drop', 0.54, board).z).toBeCloseTo(0, 5);
    expect(appearPose('drop', 0.72, board).z).toBeCloseTo(0.064, 5);
  });

  it('設定した所より奥（画像の裏）には行かない', () => {
    for (const s of seconds('drop')) expect(appearPose('drop', s, flat).z).toBeGreaterThan(-1e-9);
  });
});

describe('回りながら現れる（R1）', () => {
  it('画像の面と平行に 1 回転しながら大きくなり、行き過ぎない', () => {
    expect(appearPose('spin', 0, board)).toMatchObject({ scale: 0.001, opacity: 1, z: 0, lean: 0 });
    expect(appearPose('spin', 0, board).turn).toBeCloseTo(Math.PI * 2, 5);
    const poses = seconds('spin').map((s) => appearPose('spin', s, board));
    poses.slice(1).forEach((pose, i) => {
      expect(pose.turn).toBeLessThan((poses[i] as { turn: number }).turn);
      expect(pose.scale).toBeGreaterThan((poses[i] as { scale: number }).scale);
      expect(pose.scale).toBeLessThanOrEqual(1);
    });
  });
});

it('起き上がる・落ちてくる は、始まりの 0.3 秒で濃くなる（急に現れない）', () => {
  for (const appear of ['stand', 'drop']) {
    expect(appearPose(appear, 0, board).opacity).toBe(0);
    expect(appearPose(appear, 0.15, board).opacity).toBeCloseTo(0.5, 5);
    expect(appearPose(appear, 0.3, board).opacity).toBe(1);
  }
});
