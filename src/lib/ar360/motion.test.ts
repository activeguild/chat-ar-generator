import { describe, expect, it } from 'vitest';
import { mixPose, motionPhase, offTravel, restingPose } from '../../../runtime/ar360.js';

describe('restingPose（揺れ方。ar360-object-motion.md の R2）', () => {
  // 0.01 秒おきの 10 秒ぶん
  const poses = (motion: string, phase = 0) =>
    Array.from({ length: 1000 }, (_, i) => restingPose(motion, i / 100, phase));
  const STILL = { y: 0, tilt: 0, scale: 1 };

  it('ふわふわ浮くは、上下 0.15 m を約 5.2 秒で 1 往復する', () => {
    const quarter = (Math.PI * 2) / 1.2 / 4;
    expect(restingPose('float', 0, 0)).toEqual(STILL);
    expect(restingPose('float', quarter, 0).y).toBeCloseTo(0.15, 10);
    expect(restingPose('float', quarter * 3, 0).y).toBeCloseTo(-0.15, 10);
    expect(restingPose('float', quarter * 4, 0).y).toBeCloseTo(0, 10);
    for (const { tilt, scale } of poses('float'))
      expect({ tilt, scale }).toEqual({ tilt: 0, scale: 1 });
  });

  it('弾むは、上下 0.15 m の内側で、約 1 秒に 1 回、下の端だけで急に折り返す', () => {
    const all = poses('bounce');
    const ys = all.map((p) => p.y);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(-0.15);
    expect(Math.min(...ys)).toBeCloseTo(-0.15, 2);
    expect(Math.max(...ys)).toBeLessThanOrEqual(0.15);
    expect(Math.max(...ys)).toBeCloseTo(0.15, 3);
    // 速さ（0.01 秒ごとの差）が一度に大きく変わるのは、床に着いたときだけ
    const speed = ys.slice(1).map((y, i) => y - (ys[i] as number));
    const turns = speed
      .slice(1)
      .flatMap((v, i) => (Math.abs(v - (speed[i] as number)) > 0.004 ? [i + 1] : []));
    expect(turns.length).toBeGreaterThan(0);
    for (const i of turns) expect(ys[i]).toBeLessThan(-0.13);
    const landings = ys.filter(
      (y, i) => i > 0 && i < 999 && y <= (ys[i - 1] as number) && y < (ys[i + 1] as number),
    );
    expect(landings).toHaveLength(9);
    for (const { tilt, scale } of all) expect({ tilt, scale }).toEqual({ tilt: 0, scale: 1 });
  });

  it('左右に揺れるは、高さと大きさを変えずに、左右へ 15 度ずつ約 2.5 秒で傾く', () => {
    const all = poses('sway');
    const degrees = all.map((p) => (p.tilt * 180) / Math.PI);
    expect(Math.max(...degrees)).toBeCloseTo(15, 2);
    expect(Math.min(...degrees)).toBeCloseTo(-15, 2);
    expect(restingPose('sway', (Math.PI * 2) / 2.5, 0).tilt).toBeCloseTo(0, 10);
    for (const { y, scale } of all) expect({ y, scale }).toEqual({ y: 0, scale: 1 });
  });

  it('脈打つは、高さと向きを変えずに、大きさが 0.9〜1.1 倍を約 2 秒で往復する', () => {
    const all = poses('pulse');
    const scales = all.map((p) => p.scale);
    expect(Math.max(...scales)).toBeCloseTo(1.1, 3);
    expect(Math.min(...scales)).toBeCloseTo(0.9, 3);
    expect(restingPose('pulse', 2, 0).scale).toBeCloseTo(1, 10);
    for (const { y, tilt } of all) expect({ y, tilt }).toEqual({ y: 0, tilt: 0 });
  });

  it('揺れないは、いつも元のまま', () => {
    for (const pose of poses('still', 0.8)) expect(pose).toEqual(STILL);
  });

  it.each(['float', 'bounce', 'sway', 'pulse'])(
    '%s は、時機をずらすと同じ時刻の姿が変わる（R5）',
    (motion) => {
      expect(restingPose(motion, 1, 0.8)).not.toEqual(restingPose(motion, 1, 0));
    },
  );
});

describe('motionPhase（物どうしの動きのずれ。R5）', () => {
  // 1 周に対するずれ（0〜0.5）
  const gap = (a: number, b: number) => {
    const turns = Math.abs(a - b) / (Math.PI * 2);
    return Math.min(turns % 1, 1 - (turns % 1));
  };
  const counts = Array.from({ length: 11 }, (_, i) => i + 2);

  it.each(counts)(
    '%i 個のとき、隣どうし（一周の始めと最後も）は 1/6 周以上、どの 2 つも 1/12 周以上ずれる',
    (n) => {
      const phases = Array.from({ length: n }, (_, i) => motionPhase('bounce', i, n));
      phases.forEach((phase, i) => {
        expect(gap(phase, phases[(i + 1) % n] as number)).toBeGreaterThan(1 / 6 - 1e-9);
        phases.slice(i + 1).forEach((other) => {
          expect(gap(phase, other)).toBeGreaterThan(1 / 12 - 1e-9);
        });
      });
    },
  );

  it('1 つだけなら、ずらさない', () => {
    expect(motionPhase('sway', 0, 1)).toBe(0);
  });

  it('弾むは、ずれが 1 周すると元に戻る（1 周の途中では戻らない）', () => {
    expect(restingPose('bounce', 1, Math.PI * 2).y).toBeCloseTo(restingPose('bounce', 1, 0).y, 10);
    expect(restingPose('bounce', 1, Math.PI).y).not.toBeCloseTo(restingPose('bounce', 1, 0).y, 2);
  });

  it('ふわふわ浮くのずれは、揺れ方を選べるようにする前と同じ（番号 × 0.8）', () => {
    expect([0, 1, 11].map((i) => motionPhase('float', i, 12))).toEqual([0, 0.8, 11 * 0.8]);
  });
});

describe('mixPose（止めた姿から、動いている姿へ戻す）', () => {
  const held = { y: 0.1, tilt: -0.2, scale: 1.1 };
  const live = { y: -0.1, tilt: 0.2, scale: 0.9 };

  it('0 なら止めた姿、1 なら動いている姿、間はその割合の姿', () => {
    expect(mixPose(held, live, 0)).toEqual(held);
    expect(mixPose(held, live, 1)).toEqual(live);
    const quarter = mixPose(held, live, 0.25);
    expect(quarter.y).toBeCloseTo(0.05, 10);
    expect(quarter.tilt).toBeCloseTo(-0.1, 10);
    expect(quarter.scale).toBeCloseTo(1.05, 10);
  });
});

describe('offTravel（照準から、弾む物の通り道までの離れ具合）', () => {
  const low = { x: 0.1, y: -0.4, z: 0.9 };
  const high = { x: 0.1, y: 0.2, z: 0.9 };

  it('通り道の横なら、上下のどこでも横の離れだけになる', () => {
    expect(offTravel(low, high)).toBeCloseTo(0.1, 10);
    expect(offTravel(high, low)).toBeCloseTo(0.1, 10);
  });

  it('通り道より上・下なら、近いほうの端までの離れになる', () => {
    expect(offTravel({ x: 0, y: 0.3, z: 0.9 }, { x: 0, y: 0.5, z: 0.9 })).toBeCloseTo(0.3, 10);
    expect(offTravel({ x: 0.3, y: -0.9, z: 0.9 }, { x: 0.3, y: -0.4, z: 0.9 })).toBeCloseTo(
      0.5,
      10,
    );
  });

  it('通り道の長さが 0（動かない物）なら、その点までの離れになる', () => {
    expect(offTravel({ x: 0.3, y: 0.4, z: 0.9 }, { x: 0.3, y: 0.4, z: 0.9 })).toBeCloseTo(0.5, 10);
  });

  it('片方でもカメラの後ろに回っていたら、結んだ線が中央を通っていても離れきっている', () => {
    const behind = { x: 0.1, y: 0.2, z: 1 };
    expect(offTravel(low, behind)).toBe(Infinity);
    expect(offTravel(behind, low)).toBe(Infinity);
    expect(offTravel(behind, behind)).toBe(Infinity);
  });
});
