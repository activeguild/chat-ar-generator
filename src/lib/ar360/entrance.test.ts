import { describe, expect, it } from 'vitest';
import { entranceScale, entranceStarts } from '../../../runtime/ar360.js';

const at = (...azimuths: number[]) => entranceStarts(azimuths.map((azimuth) => ({ azimuth })));

describe('entranceStarts（登場の始まる時刻）', () => {
  it('正面に近い順に 0.15 秒おきに始まる', () => {
    const starts = at(0, 90, 180, 270);
    // 90 度と 270 度は正面から同じ角度なので、設定に書いた順
    [0, 0.15, 0.45, 0.3].forEach((s, i) => {
      expect(starts[i]).toBeCloseTo(s, 5);
    });
  });

  it('割り切れない方角でも、左右で同じ角度なら設定に書いた順', () => {
    for (const n of [7, 9, 11]) {
      const starts = at(...Array.from({ length: n }, (_, i) => (i * 360) / n));
      for (let i = 1; i <= (n - 1) / 2; i++) {
        expect(starts[i]).toBeLessThan(starts[n - i] as number);
      }
    }
  });

  it('小数の幅の弧（56.33 度）の両端も、同じ角度とみなして設定に書いた順', () => {
    const starts = at(331.835, 28.16500000000002);
    expect(starts[0]).toBe(0);
    expect(starts[1]).toBeCloseTo(0.15, 5);
  });

  it('0.01 度でも正面に近ければ、後に書いた物が先に始まる', () => {
    expect(at(30, 29.99)[1]).toBe(0);
  });

  it('左の物（330 度）は、右へ 60 度の物より先に始まる', () => {
    const starts = at(60, 330);
    expect(starts[0]).toBeCloseTo(0.15, 5);
    expect(starts[1]).toBe(0);
  });

  it('負の方角も正面からの角度で比べる', () => {
    const starts = at(-170, -10, 20);
    expect(starts[1]).toBe(0);
    expect(starts[2]).toBeCloseTo(0.15, 5);
    expect(starts[0]).toBeCloseTo(0.3, 5);
  });

  it('1 個なら、後ろにあってもすぐに始まる', () => {
    expect(at(180)).toEqual([0]);
  });

  it.each([
    [6, 0.75],
    [7, 0.9],
    [8, 0.9],
    [12, 0.9],
  ])('%i 個のとき、最後の物は %f 秒に始まる', (n, last) => {
    const starts = at(...Array.from({ length: n }, (_, i) => (i * 360) / n));
    expect(Math.max(...starts)).toBeCloseTo(last, 5);
    expect(new Set(starts).size).toBe(n);
  });
});

describe('entranceScale（登場の大きさの倍率）', () => {
  it('始まる前と始まった瞬間は 0', () => {
    expect(entranceScale(-0.1)).toBe(0);
    expect(entranceScale(0)).toBe(0);
  });

  it('0.6 秒からは、ちょうど元の大きさ', () => {
    expect(entranceScale(0.59)).not.toBe(1);
    expect(entranceScale(0.6)).toBe(1);
    expect(entranceScale(100)).toBe(1);
  });

  it('始まるとすぐ見える大きさになり、途中で約 1 割だけ大きくなる', () => {
    const scales = Array.from({ length: 59 }, (_, i) => entranceScale((i + 1) / 100));
    expect(Math.min(...scales)).toBeGreaterThan(0);
    const peak = Math.max(...scales);
    expect(peak).toBeGreaterThan(1.05);
    expect(peak).toBeLessThan(1.15);
  });
});
