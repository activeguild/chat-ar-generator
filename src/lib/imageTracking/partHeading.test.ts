import { describe, expect, it } from 'vitest';
import { orbitHeading } from '../../../runtime/part-appear.js';

const DEG = Math.PI / 180;
const car = { shape: 'car', orbit: 'normal', spin: false, appear: 'fade' };
const right = { x: 0.6, y: 0, settledFor: 1 };
/** 向きの角度（度、0〜360）。0 は右・90 は画像の上の辺の側 */
const degrees = (spec: object, at: object = {}) => {
  const turn = orbitHeading({ ...car, ...spec }, { ...right, ...at });
  return Math.round((((turn / DEG) % 360) + 360) % 360);
};

describe('回る向きへ頭を向ける（part-orbit-heading.md）', () => {
  it.each([
    ['car', '右', 0.6, 0, 90],
    ['fish', '上', 0, 0.6, 180],
    ['bird', '左', -0.6, 0, 270],
    ['car', '下', 0, -0.6, 0],
    ['fish', '右上', 0.3, 0.3, 135],
  ])('R1: %s は、中心の%sにいるとき、反時計回りに進む向きを向く', (shape, _, x, y, expected) => {
    expect(degrees({ shape }, { x, y })).toBe(expected);
  });

  it('R1: 1 周する間、進む向きと同じだけなめらかに回る', () => {
    const at = (deg: number) => {
      const place = { x: 0.6 * Math.cos(deg * DEG), y: 0.6 * Math.sin(deg * DEG), settledFor: 1 };
      return orbitHeading(car, place);
    };
    for (let deg = 0; deg < 360; deg += 1) {
      const step = Math.sin(at(deg + 1) - at(deg));
      expect(step).toBeCloseTo(Math.sin(DEG), 5);
    }
  });

  it.each([
    ['ほかの形', { shape: 'heart' }, {}],
    ['回らない物', { orbit: undefined }, {}],
    ['自転する物', { spin: true }, {}],
    ['中心に置いた物', {}, { x: 0, y: 0 }],
  ])('R2: %sの向きは変えない', (_, spec, at) => {
    expect(degrees(spec, at)).toBe(0);
  });

  it('R3: 起き上がる物は、起き終えるまで正面を向け、0.5 秒で近いほうへ向き直る', () => {
    const stand = { appear: 'stand' };
    const left = { x: -0.6, y: 0 };
    expect(degrees(stand, { ...left, settledFor: -0.1 })).toBe(0);
    expect(degrees(stand, { ...left, settledFor: 0 })).toBe(0);
    expect(degrees(stand, { ...left, settledFor: 0.25 })).toBe(315);
    expect(degrees(stand, { ...left, settledFor: 0.5 })).toBe(270);
    expect(degrees({ appear: 'drop' }, { ...left, settledFor: -0.9 })).toBe(270);
  });
});
