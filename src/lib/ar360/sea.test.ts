import { describe, expect, it } from 'vitest';
import { seaGlints, seaWaves } from '../../../runtime/ar360.js';

// 波・光の形は、360 度の絵の中の点 [横（0〜1。0.5 が正面）, 縦（0 が真上、0.5 が水平線、1 が真下）] の並び
type Shape = { points: number[][]; alpha: number };

const xs = (s: Shape) => s.points.map((p) => p[0] as number);
const ys = (s: Shape) => s.points.map((p) => p[1] as number);
const size = (values: number[]) => Math.max(...values) - Math.min(...values);
const middle = (values: number[]) => (Math.max(...values) + Math.min(...values)) / 2;
/** 絵の横の位置どうしの近さ（左右の端はつながっている） */
const apart = (a: number, b: number) => Math.abs(((((a - b + 0.5) % 1) + 1) % 1) - 0.5);

describe('seaWaves（海の波）', () => {
  const waves: Shape[] = seaWaves();

  it('毎回同じ波になる', () => {
    expect(seaWaves()).toEqual(waves);
  });

  it('どの波も水平線より下に収まる', () => {
    for (const wave of waves) {
      expect(Math.min(...ys(wave))).toBeGreaterThan(0.5);
      expect(Math.max(...ys(wave))).toBeLessThan(1);
    }
  });

  it('どの方角にも、近くと遠くの両方に波がある', () => {
    for (let sector = 0; sector < 12; sector++) {
      const here = waves.filter((w) => Math.floor((((middle(xs(w)) % 1) + 1) % 1) * 12) === sector);
      // 見下ろす角度で 25 度より下が近く、5 度までが遠く
      expect(here.some((w) => middle(ys(w)) > 0.5 + 25 / 180)).toBe(true);
      expect(here.some((w) => middle(ys(w)) < 0.5 + 5 / 180)).toBe(true);
    }
  });

  it('近くの波は大きく、遠くの波は小さい', () => {
    const mean = (list: Shape[], of: (s: Shape) => number[]) =>
      list.reduce((sum, w) => sum + size(of(w)), 0) / list.length;
    const near = waves.filter((w) => middle(ys(w)) > 0.5 + 25 / 180);
    const far = waves.filter((w) => middle(ys(w)) < 0.5 + 5 / 180);
    expect(mean(near, xs)).toBeGreaterThan(mean(far, xs) * 3);
    expect(mean(near, ys)).toBeGreaterThan(mean(far, ys) * 3);
  });

  it('足元に近いほど薄くなり、真下は波が見えない（見下ろしたとき、足元を囲む輪に見えない）', () => {
    // 見下ろす角度（度）の範囲ごとの、波の濃さのいちばん高い所と平均
    const alphas = (from: number, to: number, shapes: Shape[]) =>
      shapes
        .filter((s) => {
          const down = (middle(ys(s)) - 0.5) * 180;
          return down >= from && down < to;
        })
        .map((s) => s.alpha);
    const mean = (list: number[]) => list.reduce((sum, a) => sum + a, 0) / list.length;
    for (const shapes of [waves, seaGlints(0) as Shape[]]) {
      for (const alpha of alphas(55, 90, shapes)) expect(alpha).toBeLessThan(0.03);
      const [far, middleDown, near] = [
        mean(alphas(10, 20, shapes)),
        mean(alphas(25, 35, shapes)),
        mean(alphas(40, 50, shapes)),
      ] as const;
      expect(middleDown).toBeLessThan(far);
      expect(near).toBeLessThan(middleDown);
    }
  });
});

describe('seaGlints（海に映る太陽・月の光）', () => {
  it('天体の方角のまわり 20 度の中だけに、水平線の下から出る', () => {
    // 0 度は絵の中央、180 度は絵の端
    for (const [azimuth, x] of [
      [0, 0.5],
      [90, 0.75],
      [180, 0],
      [300, 1 / 3],
    ] as const) {
      const glints: Shape[] = seaGlints(azimuth);
      expect(glints.length).toBeGreaterThan(50);
      for (const glint of glints) {
        expect(apart(middle(xs(glint)), x)).toBeLessThan(20 / 360);
        // 形の端まで含めても、横（90 度）を向いた景色（画角の半分は約 45 度）には届かない
        for (const edge of xs(glint)) expect(apart(edge, x)).toBeLessThan(40 / 360);
        expect(Math.min(...ys(glint))).toBeGreaterThan(0.5);
        expect(Math.max(...ys(glint))).toBeLessThan(1);
      }
    }
  });

  it('天体の真下ほど明るい', () => {
    const glints: Shape[] = seaGlints(0);
    const mean = (list: Shape[]) => list.reduce((sum, g) => sum + g.alpha, 0) / list.length;
    const off = (g: Shape) => apart(middle(xs(g)), 0.5) * 360;
    expect(mean(glints.filter((g) => off(g) < 3))).toBeGreaterThan(
      mean(glints.filter((g) => off(g) >= 3)) * 1.3,
    );
  });
});
