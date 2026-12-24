import { describe, expect, it } from 'vitest';
import { orbitHeading } from '../../../runtime/part-appear.js';

const DEG = Math.PI / 180;
const STAND_SECONDS = 0.9;
const TURN_SECONDS = 0.5;
const car = { shape: 'car', orbit: 'normal', spin: false, appear: 'fade' };
/** x 0.6 から、1 秒に 36 度（10 秒で 1 周）回る */
const start = { x: 0.6, y: 0, speed: 36 * DEG, shownFor: 0 };
const heading = (spec: object, at: object = {}): number =>
  orbitHeading({ ...car, ...spec }, { ...start, ...at });
/** 向きの角度（度、0〜359）。0 は右・90 は画像の上の辺の側 */
const degrees = (spec: object, at: object = {}) =>
  Math.round((((heading(spec, at) / DEG) % 360) + 360) % 360);

describe('回る向きへ頭を向ける（part-orbit-heading.md）', () => {
  it.each([
    ['car', '右', 0.6, 0, 90],
    ['fish', '上', 0, 0.6, 180],
    ['bird', '左', -0.6, 0, 270],
    ['car', '下', 0, -0.6, 0],
    ['fish', '右上', 0.3, 0.3, 135],
  ])('R1: %s は、中心の%sから、反時計回りに進む向きで始まる', (shape, _, x, y, expected) => {
    expect(degrees({ shape }, { x, y })).toBe(expected);
  });

  it.each([
    [2.5, 180],
    [5, 270],
    [7.5, 0],
    [10, 90],
  ])('R1: 右から回り始めて %f 秒後は %i 度を向く', (shownFor, expected) => {
    expect(degrees({}, { shownFor })).toBe(expected);
  });

  it.each([
    ['ハート', { shape: 'heart' }, {}],
    ['矢印', { shape: 'arrow' }, {}],
    ['文字', { shape: undefined }, {}],
    ['回らない物', { orbit: undefined }, {}],
    ['自転する物', { spin: true }, {}],
    ['中心に置いた物', {}, { x: 0, y: 0 }],
  ])('R2: %sの向きは変えない', (_, spec, at) => {
    expect(heading(spec, { ...at, shownFor: 3 })).toBe(0);
  });

  it('R3: 起き上がる物は、起き終えるまで右を向き、0.5 秒で進む向きへ向き直る', () => {
    const stand = { appear: 'stand' };
    expect(heading(stand, { shownFor: 0 })).toBe(0);
    expect(heading(stand, { shownFor: STAND_SECONDS })).toBeCloseTo(0);
    const turned = STAND_SECONDS + TURN_SECONDS;
    expect(degrees(stand, { shownFor: turned })).toBe(degrees({}, { shownFor: turned }));
    expect(degrees(stand, { shownFor: 6 })).toBe(degrees({}, { shownFor: 6 }));
  });

  it.each([18, 36, 72])(
    'R3: 1 秒に %i 度回る物をどこに置いても、近いほうへ向き直り、途中で跳ねない',
    (speed) => {
      for (let deg = 0; deg < 360; deg += 1) {
        const at = {
          x: 0.6 * Math.cos(deg * DEG),
          y: 0.6 * Math.sin(deg * DEG),
          speed: speed * DEG,
        };
        let before = 0;
        for (let shownFor = 0; shownFor < 2; shownFor += 1 / 60) {
          const now = heading({ appear: 'stand' }, { ...at, shownFor });
          expect(Math.abs(now - before)).toBeLessThan(15 * DEG);
          before = now;
        }
        expect(Math.abs(before)).toBeLessThan((180 + speed * 1.1) * DEG);
      }
    },
  );

  it.each(['fade', 'stand'])(
    'R4: 止めた表示（%s）では、置いた所から進み始める向きを向く',
    (appear) => {
      const still = { speed: 0, shownFor: Number.POSITIVE_INFINITY };
      expect(degrees({ appear }, still)).toBe(90);
      expect(degrees({ appear }, { ...still, x: -0.6 })).toBe(270);
    },
  );
});
