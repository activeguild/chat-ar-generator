// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { type Paint, paintedJpeg, paintedPng } from '../../../test/paintedImage';
import { decodeImage, type Rgba } from './decodeImage';
import { imageColors } from './imageColors';

type Color = [number, number, number, number];
const WHITE: Color = [255, 255, 255, 255];
const BLACK: Color = [0, 0, 0, 255];
const RED: Color = [0xd7, 0x26, 0x3d, 255];
const NAVY: Color = [0x14, 0x21, 0x3d, 255];
const ORANGE: Color = [0xfc, 0xa3, 0x11, 255];
const CLEAR: Color = [0, 0, 0, 0];

const colorsOf = (data: Buffer) => imageColors(decodeImage(data) as Rgba);
const paint = (width: number, height: number, at: Paint) => colorsOf(paintedPng(width, height, at));
/** 100×100 の画像を左上から順に、[色, 画素の数] で塗る。残りは最後の色 */
const areas = (...parts: [Color, number][]) =>
  paint(100, 100, (x, y) => {
    let left = y * 100 + x;
    for (const [color, count] of parts) {
      if (left < count) return color;
      left -= count;
    }
    return (parts.at(-1) as [Color, number])[0];
  });
/** 白地の真ん中に、直径 6 割の赤い丸 */
const logo: Paint = (x, y) => (Math.hypot(x - 300, y - 300) < 180 ? RED : WHITE);

describe('imageColors（image-colors.md）', () => {
  it('白地のロゴは、広い順の色と、まわりの色を返す', () => {
    expect(paint(600, 600, logo)).toEqual({ main: ['#FFFFFF', '#D7263D'], edge: '#FFFFFF' });
  });

  it('透明な地のロゴは、見える所の色だけを返し、まわりの色は無い', () => {
    const at: Paint = (x, y) =>
      y < 30 || y >= 170 ? CLEAR : x < 60 ? CLEAR : x < 160 ? NAVY : x < 180 ? ORANGE : CLEAR;
    expect(paint(200, 200, at)).toEqual({ main: ['#14213D', '#FCA311'] });
  });

  it('半分より透けた画素は数えない（境界の両側）', () => {
    const half = (alpha: number) => areas([NAVY, 5000], [[255, 0, 0, alpha], 5000])?.main;
    expect(half(127)).toEqual(['#14213D']);
    expect(half(128)).toEqual(['#14213D', '#FF0000']);
  });

  it('1% に満たない色は入れない（境界の両側）', () => {
    const blue: Color = [0, 0, 255, 255];
    expect(areas([RED, 50], [blue, 200], [WHITE, 9750])?.main).toEqual(['#FFFFFF', '#0000FF']);
    expect(areas([blue, 99], [WHITE, 9901])?.main).toEqual(['#FFFFFF']);
    expect(areas([blue, 100], [WHITE, 9900])?.main).toEqual(['#FFFFFF', '#0000FF']);
  });

  it('広い 2 色の間の色は、10% 未満なら縁の色とみなして入れない（境界の両側）', () => {
    const gray: Color = [128, 128, 128, 255];
    const main = (count: number) =>
      areas([gray, count], [BLACK, 3500], [WHITE, 6500 - count])?.main;
    expect(main(300)).toEqual(['#FFFFFF', '#000000']);
    expect(main(999)).toEqual(['#FFFFFF', '#000000']);
    expect(main(1000)).toEqual(['#FFFFFF', '#000000', '#808080']);
    // 間の色でなければ、狭くても入れる
    expect(areas([RED, 300], [BLACK, 3500], [WHITE, 6200])?.main).toEqual([
      '#FFFFFF',
      '#000000',
      '#D7263D',
    ]);
  });

  it('近い色は 1 つにまとめ、広いほうの色を返す', () => {
    const nearRed: Color = [0xe0, 0x30, 0x48, 255];
    expect(areas([RED, 6000], [nearRed, 4000])?.main).toEqual(['#D7263D']);
  });

  it('5 色以上なら、広い順に 4 色', () => {
    expect(
      areas(
        [[0, 160, 0, 255], 1200],
        [RED, 2800],
        [[0, 0, 255, 255], 2400],
        [[255, 255, 0, 255], 2000],
        [[0, 255, 255, 255], 1600],
      )?.main,
    ).toEqual(['#D7263D', '#0000FF', '#FFFF00', '#00FFFF']);
  });

  it('細かい色の集まりで 1% を超える色が無くても、いちばん広い色を返す', () => {
    const levels = [0, 51, 102, 153, 204, 255];
    const at: Paint = (x, y) => {
      const i = (y * 108 + x) % 216;
      return [
        levels[i % 6] as number,
        levels[Math.floor(i / 6) % 6] as number,
        levels[Math.floor(i / 36)] as number,
        255,
      ];
    };
    expect(paint(108, 108, at)?.main).toHaveLength(1);
  });

  it('JPEG の細かな色のばらつきでも、同じ数の近い色になる', () => {
    const result = colorsOf(paintedJpeg(600, 600, logo));
    const expected = [WHITE, RED];
    expect(result?.main).toHaveLength(2);
    for (const [i, color] of (result?.main ?? []).entries()) {
      for (const c of [0, 1, 2]) {
        const value = Number.parseInt(color.slice(1 + c * 2, 3 + c * 2), 16);
        expect(Math.abs(value - ((expected[i] as Color)[c] as number))).toBeLessThanOrEqual(8);
      }
    }
    expect(result?.edge).toBe(result?.main[0]);
  });

  it('まわりの色は、四辺の 95% 以上が透けていない同じ色のときだけ（境界の両側）', () => {
    // 四辺の画素は 400（角は 2 回数える）。上の辺の内側の count 画素だけ赤にする
    const edge = (count: number, color: Color) =>
      paint(100, 100, (x, y) => (y === 0 && x >= 1 && x <= count ? color : WHITE))?.edge;
    expect(edge(20, RED)).toBe('#FFFFFF');
    expect(edge(21, RED)).toBeUndefined();
    expect(edge(21, [255, 255, 255, 254])).toBeUndefined();
  });

  it('全部透明なら null', () => {
    expect(paint(10, 10, () => CLEAR)).toBeNull();
  });

  it('大きな画像は、飛ばして見ても同じ色になる', () => {
    const big: Paint = (x, y) => (x < 1500 && y < 700 ? RED : WHITE);
    expect(paint(1600, 900, big)).toEqual({ main: ['#D7263D', '#FFFFFF'] });
  });
});
