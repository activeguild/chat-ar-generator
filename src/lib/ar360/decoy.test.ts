import { describe, expect, it } from 'vitest';
import { missShake, needsTouchMargin, tangentInHolder } from '../../../runtime/ar360.js';

describe('missShake（はずれを押したときの首振り）', () => {
  it('押した瞬間と 0.5 秒後は元の位置', () => {
    expect(missShake(0)).toBe(0);
    expect(missShake(0.5)).toBe(0);
    expect(missShake(3)).toBe(0);
  });

  it('左右の両方へ動き、だんだん小さくなる', () => {
    const at = Array.from({ length: 49 }, (_, i) => missShake((i + 1) / 100));
    expect(Math.max(...at)).toBeGreaterThan(0.1);
    expect(Math.min(...at)).toBeLessThan(-0.1);
    expect(Math.max(...at.map(Math.abs))).toBeLessThanOrEqual(0.25);
    const largest = (from: number, to: number) => Math.max(...at.slice(from, to).map(Math.abs));
    expect(largest(0, 16)).toBeGreaterThan(largest(33, 49));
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

describe('needsTouchMargin（形から少し外れた所を押しても、触れたことにするか）', () => {
  it('押すしか見つける方法が無い物だけ（回る物と、はずれのあるゲームのすべての物）', () => {
    expect(needsTouchMargin(3, false)).toBe(true);
    expect(needsTouchMargin(0, true)).toBe(true);
    expect(needsTouchMargin(-3, true)).toBe(true);
    // 見つめても見つけられる物は、形を押したときだけ
    expect(needsTouchMargin(0, false)).toBe(false);
  });
});
