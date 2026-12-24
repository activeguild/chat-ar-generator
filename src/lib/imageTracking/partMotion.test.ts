import { describe, expect, it } from 'vitest';
import { layerOrder, motionPose } from '../../../runtime/part-appear.js';

const RIGHT = Math.PI / 2;
const REST = { scale: 1, roll: 0, y: 0, z: 0 };
const standing = { angle: RIGHT, size: 0.5 };
const flat = { angle: 0, size: 0.5 };
const MOTIONS = ['float', 'bounce', 'sway', 'pulse'] as const;
const PERIODS = { float: 3.6, bounce: 0.9, sway: 2.4, pulse: 1.8 };
const times = Array.from({ length: 1000 }, (_, i) => i / 100);
/** 動き出してから十分にたった姿 */
const full = (motion: string, clock: number, place: object = standing, order = 0) =>
  motionPose(motion, { since: 10, clock, order }, { ...standing, ...place });
const poses = (motion: string, place: object = standing) =>
  times.map((t) => full(motion, t, place));
const range = (values: number[]) => [Math.min(...values), Math.max(...values)] as const;
const far = (a: typeof REST, b: typeof REST) =>
  Math.abs(a.scale - b.scale) +
  Math.abs(a.roll - b.roll) +
  Math.abs(a.y - b.y) +
  Math.abs(a.z - b.z);

describe('出た後の動き（part-motion.md の R2〜R4）', () => {
  it.each([undefined, 'still'])('%s は動かない', (motion) => {
    expect(motionPose(motion, { since: 10, clock: 1.3, order: 1 }, standing)).toEqual(REST);
  });

  it.each(MOTIONS)(
    '%s: 登場し終えるまでは動かず、時計がいつでも、止まった姿からなめらかに始まる',
    (motion) => {
      for (const clock of times.slice(0, 400)) {
        const at = (since: number) =>
          motionPose(motion, { since, clock: clock + since, order: 3 }, standing);
        expect(at(-0.01)).toEqual(REST);
        expect(at(0)).toEqual(REST);
        let before = REST;
        for (let since = 0.02; since < 0.8; since += 0.02) {
          const now = at(since);
          expect(far(now, before)).toBeLessThan(0.035);
          before = now;
        }
      }
    },
  );

  it.each(MOTIONS)('%s: 動き出して 0.6 秒で、いっぱいの幅になる', (motion) => {
    const at = (since: number) => motionPose(motion, { since, clock: 0.3, order: 0 }, standing);
    expect(at(0.6)).toEqual(at(10));
    expect(far(at(0.3), REST)).toBeLessThan(far(at(0.6), REST));
  });

  it('ふわふわ浮く: 大きさの 0.12 倍まで上がり、3.6 秒で戻る', () => {
    const [low, high] = range(poses('float').map((p) => p.z));
    expect(low).toBeCloseTo(0, 5);
    expect(high).toBeCloseTo(0.06, 4);
    expect(full('float', 1.8).z).toBeCloseTo(0.06, 5);
    expect(full('float', 3.6).z).toBeCloseTo(0, 5);
  });

  it('弾む: 大きさの 0.15 倍まで上がり、0.9 秒ごとに床で向きが急に変わる', () => {
    const [low, high] = range(poses('bounce').map((p) => p.z));
    expect(low).toBeGreaterThanOrEqual(0);
    expect(high).toBeCloseTo(0.075, 4);
    const at = (t: number) => full('bounce', t).z;
    expect(at(0.9)).toBeCloseTo(0, 5);
    expect(at(0.88)).toBeGreaterThan(at(0.89));
    expect(at(0.92)).toBeGreaterThan(at(0.91));
    expect(at(0.45)).toBeCloseTo(0.075, 5);
  });

  it('左右に揺れる: 2.4 秒で、左右に 8 度ずつ傾く', () => {
    const [left, right] = range(poses('sway').map((p) => p.roll));
    expect(left).toBeCloseTo((-8 * Math.PI) / 180, 4);
    expect(right).toBeCloseTo((8 * Math.PI) / 180, 4);
    expect(full('sway', 0.6).roll).toBeCloseTo((8 * Math.PI) / 180, 5);
    expect(full('sway', 2.4).roll).toBeCloseTo(0, 5);
  });

  it.each([15, 30, 45, 60, 75, 90])(
    '左右に揺れる: %i 度に起こした部品も、下の角が画像に沈まない',
    (tilt) => {
      const angle = (tilt * Math.PI) / 180;
      for (const { roll, z } of poses('sway', { angle, size: 1 })) {
        // 下の角は、傾いた分だけ部品の面に沿って下がる。その z の向きの分
        const drop = 0.5 * Math.abs(Math.sin(roll)) * Math.sin(angle);
        expect(z - drop).toBeGreaterThanOrEqual(-1e-9);
      }
    },
  );

  it('脈打つ: 1〜1.1 倍に、1.8 秒で 1 回伸び縮みする', () => {
    const [small, large] = range(poses('pulse').map((p) => p.scale));
    expect(small).toBeCloseTo(1, 5);
    expect(large).toBeCloseTo(1.1, 4);
    expect(full('pulse', 0.9).scale).toBeCloseTo(1.1, 5);
    expect(full('pulse', 1.8).scale).toBeCloseTo(1, 5);
  });

  it('脈打つ: 止まった姿で下が沈んでいる立体（ハート・球）は、それより深く沈まない', () => {
    for (const { scale, z } of poses('pulse', { sink: 0.2 }))
      expect(z - 0.2 * scale).toBeCloseTo(-0.2, 10);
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
    expect(full('float', 1.8, flat).y).toBeCloseTo(0.06, 5);
  });

  it.each(MOTIONS)(
    '%s: 出た時刻が違っても、並べた部品の動きがそろわない（隣とは 1 回の 3 割以上ずれる）',
    (motion) => {
      const period = PERIODS[motion];
      // order 番の部品の動きは、0 番の部品を「何秒か進めた」動きと同じになる。その秒数を割合で測る
      const phaseOf = (order: number) => {
        const steps = Array.from({ length: 1000 }, (_, i) => i / 1000);
        const gap = (phase: number) =>
          [0.1, 0.37, 0.71].reduce(
            (sum, t) =>
              sum +
              far(full(motion, t * period, standing, order), full(motion, (t + phase) * period)),
            0,
          );
        return steps.reduce((best, phase) => (gap(phase) < gap(best) ? phase : best));
      };
      const phases = Array.from({ length: 20 }, (_, i) => phaseOf(i));
      const apart = (a: number, b: number) => Math.min(Math.abs(a - b), 1 - Math.abs(a - b));
      for (const [i, a] of phases.entries())
        for (const [k, b] of phases.slice(i + 1).entries())
          expect(apart(a, b)).toBeGreaterThan(k === 0 ? 0.3 : 0.03);
    },
  );
});

describe('寝かせて重ねた板を塗る順（part-motion.md の R10）', () => {
  const flat = { type: 'text', tilt: 0, x: 0, y: 0, z: 0, size: 0.5 };
  const layers = (parts: object[]) => parts.map((part) => layerOrder(parts, part));

  it('画像の面の板は、低いものから、同じ高さなら並びの順に塗り、奥行きは同じ高さの板を塗った後に書く', () => {
    const [upper, moving, after] = layers([
      { ...flat, z: 0.02 },
      { ...flat, type: 'image', motion: 'pulse' },
      { ...flat },
    ]);
    expect(moving?.color).toBeLessThan(Number(after?.color));
    expect(after?.color).toBeLessThan(Number(after?.depth));
    expect(after?.depth).toBeLessThan(Number(upper?.color));
    expect(moving?.depth).toBe(after?.depth);
    expect(moving?.at).toBeNull();
  });

  it('画像の面の板も、動く板と重なりがつながらなければ塗り重ねない', () => {
    const [text, image, far] = layers([
      { ...flat, y: -0.2 },
      { ...flat, type: 'image' },
      { ...flat, type: 'link', x: 0.9, size: 0.2, motion: 'pulse' },
    ]);
    expect([text, image, far]).toEqual([null, null, null]);
  });

  it('縦に長い板が揺れて、上の端が横の板に届くときも塗り重ねる', () => {
    const banner = { ...flat, type: 'image', size: 0.4, span: 4, motion: 'sway' };
    expect(layers([banner, { ...flat, size: 0.1, span: 0.3, x: 0.33, y: 0.76 }])).toEqual([
      expect.anything(),
      expect.anything(),
    ]);
  });

  it('画像の面で中心の周りを回る板は、通り道に重なる板と塗り重ねる', () => {
    const [photo, moving, turning, far] = layers([
      { ...flat, size: 0.4 },
      { ...flat, size: 0.3, motion: 'pulse' },
      { ...flat, x: 0.4, size: 0.2, orbit: 'slow' },
      { ...flat, x: 1, y: 1, size: 0.1 },
    ]);
    expect(moving?.color).toBeLessThan(Number(turning?.color));
    expect(photo?.color).toBeLessThan(Number(moving?.color));
    expect(far).toBeNull();
  });

  it('画像の面の板が最大の 20 個でも、ランタン（-2）の後、形の光（-1）の前に収まる', () => {
    const orders = layers(Array.from({ length: 20 }, () => ({ ...flat, motion: 'float' })));
    expect(Math.min(...orders.map((order) => Number(order?.color)))).toBeGreaterThan(-2);
    expect(Math.max(...orders.map((order) => Number(order?.depth)))).toBeLessThan(-1);
  });

  it('浮かせた板は、同じ高さで重なる板だけを、いちばん大きい板の中心で並びの順に塗る', () => {
    const [small, big, other, ground] = layers([
      { ...flat, z: 0.03, motion: 'float' },
      { ...flat, type: 'image', x: 0.1, y: 0.2, z: 0.03, size: 0.9 },
      { ...flat, z: 0.04 },
      { ...flat },
    ]);
    expect(small?.at).toEqual({ x: 0.1, y: 0.2, z: 0.03 });
    expect(big?.at).toEqual(small?.at);
    expect(small?.color).toBeLessThan(Number(big?.color));
    expect(big?.color).toBeLessThan(Number(big?.depth));
    expect(small?.depth).toBe(big?.depth);
    expect([other, ground]).toEqual([null, null]);
  });

  it('浮かせた板は、重なりがつながる板までを 1 つのかたまりにし、離れた板・回る板は入れない', () => {
    const raised = { ...flat, z: 0.3, size: 0.4 };
    const [moving, next, chained, apart, turning] = layers([
      { ...raised, motion: 'float' },
      { ...raised, x: 0.5 },
      { ...raised, x: 1 },
      { ...raised, x: -0.53, motion: 'float' },
      { ...raised, orbit: 'slow' },
    ]);
    expect([moving, next, chained].every((order) => order !== null)).toBe(true);
    expect(chained?.depth).toBe(moving?.depth);
    expect([apart, turning]).toEqual([null, null]);
  });

  it('縦の重なりは、板の高さで見る', () => {
    const raised = { ...flat, z: 0.3, size: 0.4 };
    const pair = (span: number) =>
      layers([
        { ...raised, span, motion: 'float' },
        { ...raised, span, y: 0.4 },
      ]);
    expect(pair(1.5)).toEqual([expect.anything(), expect.anything()]);
    expect(pair(0.5)).toEqual([null, null]);
  });

  it('同じ高さに動く板が無い、または同じ高さの板が 1 枚だけなら塗り重ねない', () => {
    expect(layers([{ ...flat }, { ...flat, motion: 'still' }])).toEqual([null, null]);
    expect(
      layers([
        { ...flat, z: 0.3 },
        { ...flat, z: 0.3 },
      ]),
    ).toEqual([null, null]);
    expect(
      layers([
        { ...flat, motion: 'float' },
        { ...flat, z: 0.1 },
      ]),
    ).toEqual([null, null]);
  });

  it('立てた板・3D の形・ナレーション・画像にぴったり重ねた動画は塗り重ねない', () => {
    const others = [
      { ...flat, tilt: 90, motion: 'float' },
      { ...flat, type: 'shape', motion: 'float' },
      { type: 'narration' },
      { ...flat, type: 'video', fitImage: true },
    ];
    const none = others.map(() => null);
    expect(layers([...others, { ...flat }])).toEqual([...none, null]);
    expect(layers([...others, { ...flat }, { ...flat, motion: 'float' }]).slice(0, 4)).toEqual(
      none,
    );
  });
});
