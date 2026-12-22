import { describe, expect, it } from 'vitest';
import { hasWalkedUp } from '../../../runtime/ar360.js';

describe('hasWalkedUp（歩いて近づくで、物の所まで来たか）', () => {
  const at = (x: number, y: number, z: number) => ({ x, y, z });

  it('水平に 1.6 m 未満まで近づいたら来たとみなす', () => {
    expect(hasWalkedUp(at(0, 0, -5), at(0, 0, -3.41), 5)).toBe(true);
    expect(hasWalkedUp(at(0, 0, -5), at(0, 0, -3.4), 5)).toBe(false);
    expect(hasWalkedUp(at(3, 0, -4), at(3, 0, -4), 5)).toBe(true);
  });

  it('高さは見ない。1.6 m より高い物（2.5 m）や、いちばん高い物（5 m）も真下まで来れば見つかる', () => {
    expect(hasWalkedUp(at(-5, 2.5, 0), at(-5, 0, 0), 5)).toBe(true);
    expect(hasWalkedUp(at(-5, 5, 0), at(-4, 0, 0), 5)).toBe(true);
    expect(hasWalkedUp(at(-5, 2.5, 0), at(-3, 0, 0), 5)).toBe(false);
  });

  it('始めから近い物は、始めより 0.3 m を超えて近づくまで見つからない', () => {
    expect(hasWalkedUp(at(0, 0, -1), at(0, 0, 0), 1)).toBe(false);
    expect(hasWalkedUp(at(0, 0, -1), at(0, 0, -0.25), 1)).toBe(false);
    expect(hasWalkedUp(at(0, 0, -1.5), at(0, 0, -0.25), 1.55)).toBe(false);
    expect(hasWalkedUp(at(0, 0, -1), at(0, 0, -0.35), 1)).toBe(true);
    // 高い物でも、始めの距離は水平に測る
    expect(hasWalkedUp(at(0, 3, -1), at(0, 0, 0), 1)).toBe(false);
  });
});
