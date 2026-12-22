import { describe, expect, it } from 'vitest';
import { labelHeight } from '../../../runtime/ar360.js';

const DEG = 180 / Math.PI;
const LABEL_HALF = 0.2;
/** いちばん大きい形（半径 0.7 m × 大きさ）の、見上げたときの上の縁の角度 */
const topOf = (scale: number, height: number, distance: number) =>
  (Math.atan2(height, distance) + Math.asin((0.7 * scale) / Math.hypot(height, distance))) * DEG;
/** ラベルの下の縁の角度 */
const labelBottom = (scale: number, height: number, distance: number) =>
  Math.atan2(height + labelHeight(scale, height, distance) - LABEL_HALF, distance) * DEG;

describe('labelHeight（物の中心からラベルの中心までの高さ）', () => {
  it('目の高さ以下の物では、いままでどおり大きさだけで決まる', () => {
    expect(labelHeight(1, 0, 5)).toBe(1);
    expect(labelHeight(2, 0, 5)).toBe(1.5);
    expect(labelHeight(0.2, -2, 1)).toBeCloseTo(0.6);
  });

  it.each([
    ['らせんの上の端', 1, 2.5, 5],
    ['らせんの途中', 1, 1.5, 5],
    ['ばらばらの近くて高い物', 1, 1.5, 3],
    ['大きい物', 2, 2.5, 6],
    ['遠い物', 1, 5, 20],
    ['いちばん高い物', 1, 5, 8],
  ])(
    '%s（大きさ %s・高さ %s m・距離 %s m）は、見上げても形に重ならない',
    (_n, scale, height, distance) => {
      expect(labelBottom(scale, height, distance)).toBeGreaterThan(topOf(scale, height, distance));
    },
  );

  it('真上に近い物でも、離しすぎない（1 m まで）', () => {
    expect(labelHeight(1, 5, 1)).toBe(2);
    expect(labelHeight(3, 0.5, 1)).toBe(3);
  });
});
