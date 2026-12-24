import { describe, expect, it } from 'vitest';
import { motionDelay, motionPose } from '../../../runtime/part-appear.js';

const RIGHT = Math.PI / 2;
const REST = { scale: 1, roll: 0, y: 0, z: 0 };
const standing = { angle: RIGHT, size: 0.5 };
const flat = { angle: 0, size: 0.5 };
const MOTIONS = ['float', 'bounce', 'sway', 'pulse'] as const;
const times = Array.from({ length: 1000 }, (_, i) => i / 100);
const poses = (motion: string, place = standing) => times.map((t) => motionPose(motion, t, place));
const range = (values: number[]) => [Math.min(...values), Math.max(...values)] as const;

describe('出た後の動き（part-motion.md の R2〜R4）', () => {
  it.each([undefined, 'still'])('%s は動かない', (motion) => {
    expect(motionPose(motion, 1.3, standing)).toEqual(REST);
  });

  it.each(MOTIONS)('%s: 登場し終えるまでは動かず、止まった姿からなめらかに始まる', (motion) => {
    expect(motionPose(motion, -0.5, standing)).toEqual(REST);
    for (const value of Object.entries(motionPose(motion, 0, standing)))
      expect(value[1]).toBeCloseTo(REST[value[0] as keyof typeof REST], 10);
    const { scale, roll, z } = motionPose(motion, 0.01, standing);
    expect(Math.abs(scale - 1) + Math.abs(roll) + Math.abs(z)).toBeLessThan(0.02);
  });

  it('ふわふわ浮く: 大きさの 0.12 倍まで上がり、約 3.6 秒で戻る', () => {
    const [low, high] = range(poses('float').map((p) => p.z));
    expect(low).toBeCloseTo(0, 5);
    expect(high).toBeCloseTo(0.06, 4);
    expect(motionPose('float', 1.8, standing).z).toBeCloseTo(0.06, 5);
    expect(motionPose('float', 3.6, standing).z).toBeCloseTo(0, 5);
  });

  it('弾む: 大きさの 0.15 倍まで上がり、約 0.9 秒ごとに床で向きが急に変わる', () => {
    const [low, high] = range(poses('bounce').map((p) => p.z));
    expect(low).toBeGreaterThanOrEqual(0);
    expect(high).toBeCloseTo(0.075, 4);
    const at = (t: number) => motionPose('bounce', t, standing).z;
    expect(at(0.9)).toBeCloseTo(0, 5);
    expect(at(0.88)).toBeGreaterThan(at(0.89));
    expect(at(0.92)).toBeGreaterThan(at(0.91));
    expect(at(0.45)).toBeCloseTo(0.075, 5);
  });

  it('左右に揺れる: 8 度ずつ傾き、立てた部品は下の角が画像に沈まない分だけ上がる', () => {
    const swayed = poses('sway');
    const [left, right] = range(swayed.map((p) => p.roll));
    expect(left).toBeCloseTo((-8 * Math.PI) / 180, 4);
    expect(right).toBeCloseTo((8 * Math.PI) / 180, 4);
    expect(motionPose('sway', 2.4, standing).roll).toBeCloseTo(0, 5);
    for (const { roll, z } of swayed)
      expect(z - 0.25 * Math.abs(Math.sin(roll))).toBeGreaterThanOrEqual(-1e-9);
  });

  it.each([15, 30, 45, 60, 75])(
    '左右に揺れる: 斜め（%i 度）に起こした部品も、下の角が画像に沈まない',
    (tilt) => {
      const angle = (tilt * Math.PI) / 180;
      for (const { roll, z } of poses('sway', { angle, size: 1 })) {
        // 部品の下の左右の角は、傾いた分だけ面に沿って下がる。その z の向きの分
        const drop = 0.5 * Math.abs(Math.sin(roll)) * Math.sin(angle);
        expect(z - drop).toBeGreaterThanOrEqual(-1e-9);
      }
    },
  );

  it('脈打つ: 止まった姿で下が沈んでいる立体（ハート・球）は、それより深く沈まない', () => {
    for (const t of times) {
      const { scale, z } = motionPose('pulse', t, { ...standing, sink: 0.2 });
      expect(z - 0.2 * scale).toBeCloseTo(-0.2, 10);
    }
  });

  it.each([
    ['float', 3.6],
    ['bounce', 0.9],
    ['sway', 2.4],
    ['pulse', 1.8],
  ] as const)(
    '%s: 並べた部品の動きがそろわない（隣とは 1 回の 3 割以上、20 個のどれとも 3%% 以上ずれる）',
    (motion, period) => {
      const phases = Array.from({ length: 20 }, (_, i) => (motionDelay(motion, i) / period) % 1);
      const apart = (a: number, b: number) => Math.min(Math.abs(a - b), 1 - Math.abs(a - b));
      for (const [i, a] of phases.entries()) {
        expect(motionDelay(motion, i)).toBeLessThan(period);
        for (const [k, b] of phases.slice(i + 1).entries())
          expect(apart(a, b)).toBeGreaterThan(k === 0 ? 0.3 : 0.03);
      }
    },
  );

  it('動かない部品は遅らせない', () => {
    expect(motionDelay('still', 3)).toBe(0);
  });

  it('脈打つ: 1〜1.1 倍に、約 1.8 秒で 1 回伸び縮みする', () => {
    const [small, large] = range(poses('pulse').map((p) => p.scale));
    expect(small).toBeCloseTo(1, 5);
    expect(large).toBeCloseTo(1.1, 4);
    expect(motionPose('pulse', 1.8, standing).scale).toBeCloseTo(1, 5);
  });

  it.each(MOTIONS)(
    '%s: 寝かせた部品は画像の面の上だけで動き、立てた部品は手前にだけ動く',
    (motion) => {
      for (const { z } of poses(motion, flat)) expect(z).toBeCloseTo(0, 10);
      for (const { y, z } of poses(motion)) {
        expect(y).toBeCloseTo(0, 10);
        expect(z).toBeGreaterThanOrEqual(0);
      }
    },
  );

  it('寝かせた部品は、画像の上の辺の側へ浮く', () => {
    expect(motionPose('float', 1.8, flat).y).toBeCloseTo(0.06, 5);
  });
});
