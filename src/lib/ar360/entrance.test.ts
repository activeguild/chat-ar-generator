import { describe, expect, it } from 'vitest';
import {
  entrancePose,
  entranceScale,
  entranceSeconds,
  entranceStarts,
} from '../../../runtime/ar360.js';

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

describe('登場のしかた（ar360-entrance-style.md）', () => {
  const place = { height: 0, distance: 5, size: 1 };
  const REST = { scale: 1, y: 0, turn: 0 };
  const poses = (style: string, at = place) =>
    Array.from({ length: 90 }, (_, i) => entrancePose(style, (i + 0.5) / 100, at));
  const steps = (values: number[]) => values.slice(1).map((v, i) => v - (values[i] as number));

  it('1 つの長さは、ふくらむが 0.6 秒、ほかは 0.9 秒', () => {
    expect(['pop', 'drop', 'rise', 'spin'].map(entranceSeconds)).toEqual([0.6, 0.9, 0.9, 0.9]);
  });

  it.each([
    [1, 0],
    [4, 0.45],
    [5, 0.6],
    [12, 0.6],
  ])('降ってくる物が %i 個のとき、最後の物は %f 秒に始まる（R3）', (n, last) => {
    const placements = Array.from({ length: n }, (_, i) => ({ azimuth: (i * 360) / n }));
    const starts = entranceStarts(placements, entranceSeconds('drop'));
    expect(Math.max(...starts)).toBeCloseTo(last, 5);
  });

  it.each(['pop', 'drop', 'rise', 'spin'])('%s: 始まるまでは見えない（R5）', (style) => {
    expect(entrancePose(style, 0, place).scale).toBe(0);
    expect(entrancePose(style, -0.1, place).scale).toBe(0);
  });

  it.each(['pop', 'drop', 'rise', 'spin'])(
    '%s: 終わるとちょうど元の位置・向き・大きさ（R3）',
    (style) => {
      expect(entrancePose(style, entranceSeconds(style), place)).toEqual(REST);
      expect(entrancePose(style, 100, place)).toEqual(REST);
    },
  );

  it('ふくらむは大きさだけが変わり、いままでと同じ（R1）', () => {
    expect(entrancePose('pop', 0.3, place)).toEqual({ scale: entranceScale(0.3), y: 0, turn: 0 });
  });

  it('降ってくるは 6 m 上から落ち、0.54 秒で着いて、一度だけ小さく弾む（R2）', () => {
    expect(entrancePose('drop', 0.0001, place).y).toBeCloseTo(6, 3);
    expect(entrancePose('drop', 0.54, place).y).toBeCloseTo(0, 5);
    const ys = poses('drop').map((pose) => pose.y);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
    // 向きが変わるのは、着いて弾み始めるときと、弾んだてっぺんの 2 回だけ
    const signs = steps(ys).map(Math.sign);
    expect(signs.filter((sign, i) => i > 0 && sign !== signs[i - 1])).toEqual([1, -1]);
    const hop = Math.max(...ys.slice(54));
    expect(hop).toBeGreaterThan(0.2);
    expect(hop).toBeLessThan(0.8);
    expect(poses('drop').every((pose) => pose.scale === 1 && pose.turn === 0)).toBe(true);
  });

  it('浮き上がるは 6 m 下から上がり続け、行き過ぎない（R2）', () => {
    expect(entrancePose('rise', 0.0001, place).y).toBeCloseTo(-6, 1);
    const ys = poses('rise').map((pose) => pose.y);
    expect(steps(ys).every((step) => step > 0)).toBe(true);
    expect(Math.max(...ys)).toBeLessThanOrEqual(0);
    // 進む幅はだんだん小さくなり、急に止まらない
    expect(steps(steps(ys)).every((change) => change < 0)).toBe(true);
    expect(poses('rise').every((pose) => pose.scale === 1 && pose.turn === 0)).toBe(true);
  });

  it('回って現れるは、大きくなりながら縦の軸で 1 回転する（R2）', () => {
    expect(entrancePose('spin', 0.0001, place).turn).toBeCloseTo(Math.PI * 2, 2);
    const spins = poses('spin');
    expect(steps(spins.map((pose) => pose.scale)).every((step) => step > 0)).toBe(true);
    expect(steps(spins.map((pose) => pose.turn)).every((step) => step < 0)).toBe(true);
    expect(Math.max(...spins.map((pose) => pose.scale))).toBeLessThanOrEqual(1);
    expect(spins.every((pose) => pose.y === 0)).toBe(true);
  });

  it('遠い物・低い物も画面の外（水平から 30 度より外）から始まる（決定 5）', () => {
    for (const at of [
      { height: 0, distance: 20, size: 3 },
      { height: -2, distance: 5, size: 1 },
      { height: 3, distance: 5, size: 1 },
      { height: 0, distance: 1, size: 0.2 },
      { height: -2, distance: 20, size: 3 },
      { height: 5, distance: 20, size: 0.2 },
      { height: 5, distance: 1, size: 3 },
      { height: -2, distance: 1, size: 3 },
    ]) {
      const edge = Math.tan(Math.PI / 6) * at.distance;
      const top = at.height + entrancePose('drop', 0.0001, at).y - at.size / 2;
      // ラベルは物の中心から上へ 0.5 + 大きさの半分の所にあり、高さの半分は 0.245
      const bottom = at.height + entrancePose('rise', 0.0001, at).y + 0.745 + at.size / 2;
      expect(top).toBeGreaterThan(edge);
      expect(bottom).toBeLessThan(-edge);
    }
  });

  it('画面の外まで高く・低く置いた物も、2 m 上・下から始まる（R2）', () => {
    const near = { distance: 1, size: 1 };
    expect(entrancePose('drop', 0.0001, { ...near, height: 5 }).y).toBeCloseTo(2, 3);
    expect(entrancePose('rise', 0.0001, { ...near, height: -2 }).y).toBeCloseTo(-2, 2);
  });
});
