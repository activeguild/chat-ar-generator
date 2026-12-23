import { describe, expect, it } from 'vitest';
import {
  insideLabel,
  isCovered,
  missShake,
  tangentInHolder,
  touchReach,
} from '../../../runtime/ar360.js';

describe('missShake（はずれを押したときの首振り）', () => {
  it('押した瞬間と 0.5 秒後は元の位置', () => {
    expect(missShake(0, 5)).toBe(0);
    expect(missShake(0.5, 5)).toBe(0);
    expect(missShake(3, 5)).toBe(0);
  });

  it('左右の両方へ動き、だんだん小さくなる', () => {
    const at = Array.from({ length: 49 }, (_, i) => missShake((i + 1) / 100, 5));
    expect(Math.max(...at)).toBeGreaterThan(0.1);
    expect(Math.min(...at)).toBeLessThan(-0.1);
    expect(Math.max(...at.map(Math.abs))).toBeLessThanOrEqual(0.25);
    const largest = (from: number, to: number) => Math.max(...at.slice(from, to).map(Math.abs));
    expect(largest(0, 16)).toBeGreaterThan(largest(33, 49));
  });
});

describe('missShake の長さと、近い物の揺れ幅', () => {
  it('0.5 秒の手前までは揺れている', () => {
    expect(missShake(0.45, 5)).not.toBe(0);
  });

  it('近い物は、画面で大きく飛ばないように揺れ幅を距離に合わせて小さくする', () => {
    expect(missShake(0.04, 1)).toBeCloseTo(missShake(0.04, 20) * 0.24, 5);
    expect(missShake(0.04, 5)).toBe(missShake(0.04, 20));
  });
});

describe('tangentInHolder（体験する人から見て右の向き）', () => {
  // holder を y 軸まわりに turn 回した中での (x, z) を、外の向きに戻す
  const outside = ({ x, z }: { x: number; z: number }, turn: number) => ({
    x: x * Math.cos(turn) + z * Math.sin(turn),
    z: -x * Math.sin(turn) + z * Math.cos(turn),
  });

  it.each([
    ['正面', 0, 1, 0],
    ['右', 90, 0, 1],
    ['後ろ', 180, -1, 0],
    ['左', 270, 0, -1],
  ])('%s の物は、holder がどちらを向いていても、中心の人から見て右', (_name, deg, x, z) => {
    for (const turn of [0, 1, -2]) {
      const right = outside(tangentInHolder(deg, turn), turn);
      expect(right.x).toBeCloseTo(x, 5);
      expect(right.z).toBeCloseTo(z, 5);
    }
  });
});

describe('touchReach（形に当たらなくても、中心から何 px まで触れたことにするか）', () => {
  it('はずれのあるゲームでは、小さい物を押せるだけのゆとり（24 px）で止める', () => {
    expect(touchReach(false, true, 5)).toBe(24);
    // 大きい物・近い物の横の空いた所を押しても、選んだことにしない
    expect(touchReach(false, true, 365)).toBe(24);
    expect(touchReach(true, true, 365)).toBe(24);
  });

  it('はずれの無いゲームでは、回る物だけ、見かけの大きさまで広げる', () => {
    expect(touchReach(true, false, 5)).toBe(24);
    expect(touchReach(true, false, 80)).toBe(80);
    // 見つめても見つけられる物は、形を押したときだけ
    expect(touchReach(false, false, 80)).toBeNull();
  });
});

describe('isCovered（物の中心が、ほかの物に隠れて見えないか）', () => {
  it('手前にほかの物があるときだけ隠れている', () => {
    expect(isCovered([{ index: 1, distance: 3 }], 0, 10)).toBe(true);
    // 自分がいちばん手前
    const own = [
      { index: 0, distance: 9 },
      { index: 1, distance: 12 },
    ];
    expect(isCovered(own, 0, 10)).toBe(false);
  });

  it('輪の穴を通して奥の物に当たっても、何にも当たらなくても、隠れていない', () => {
    expect(isCovered([{ index: 1, distance: 15 }], 0, 10)).toBe(false);
    expect(isCovered([], 0, 10)).toBe(false);
  });
});

describe('insideLabel（ラベルの画像の、見えている所か）', () => {
  it('角丸の札の中だけ。透明な四隅と縁の余白は外す', () => {
    expect(insideLabel({ x: 0.5, y: 0.5 })).toBe(true);
    // 左右の端は丸い（中ほどの高さなら端まで、四隅は透明）
    expect(insideLabel({ x: 0.01, y: 0.5 })).toBe(true);
    expect(insideLabel({ x: 0.99, y: 0.5 })).toBe(true);
    expect(insideLabel({ x: 0.02, y: 0.88 })).toBe(false);
    expect(insideLabel({ x: 0.98, y: 0.12 })).toBe(false);
    // 上下 8 px ずつは余白
    expect(insideLabel({ x: 0.5, y: 0.95 })).toBe(false);
    expect(insideLabel({ x: 0.5, y: 0.9 })).toBe(true);
  });
});
