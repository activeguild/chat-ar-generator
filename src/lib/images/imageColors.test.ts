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

  it('広い 2 色の間の色は、細く散って 10% 未満なら縁の色とみなして入れない（境界の両側）', () => {
    const gray: Color = [128, 128, 128, 255];
    // 白と黒の境に、1 画素の幅の灰色を lines 本
    const main = (lines: number) =>
      paint(200, 200, (x) => {
        const at = x % 10;
        if (at === 0 && x / 10 < lines) return gray;
        return at < 4 ? BLACK : WHITE;
      })?.main;
    expect(main(6)).toEqual(['#FFFFFF', '#000000']);
    expect(main(19)).toEqual(['#FFFFFF', '#000000']);
    expect(main(20)).toEqual(['#FFFFFF', '#000000', '#808080']);
    // 間の色でなければ、狭くても入れる
    expect(areas([RED, 300], [BLACK, 3500], [WHITE, 6200])?.main).toEqual([
      '#FFFFFF',
      '#000000',
      '#D7263D',
    ]);
  });

  it('白と黒の間の暗い色や、2 色の間の色でも、まとまった面ならロゴの色として入れる', () => {
    for (const [color, name] of [
      [NAVY, '#14213D'],
      [[0x5c, 0x40, 0x33, 255], '#5C4033'],
    ] as [Color, string][]) {
      expect(areas([color, 800], [BLACK, 1200], [WHITE, 8000])?.main).toEqual([
        '#FFFFFF',
        '#000000',
        name,
      ]);
    }
    expect(
      areas(
        [[0xe8, 0x72, 0x25, 255], 600],
        [[0xfc, 0xd0, 0x10, 255], 900],
        [RED, 1500],
        [WHITE, 7000],
      )?.main,
    ).toEqual(['#FFFFFF', '#D7263D', '#FCD010', '#E87225']);
  });

  it('ぼけた影があっても、小さなロゴの色や、似た 2 色で塗った面を落とさない', () => {
    // 縁が大きくぼけた黒い丸と、離れた所の小さな面（約 1.7%）
    const shadow = (color: Color, blur: number) =>
      paint(1000, 1000, (x, y) => {
        if (x >= 850 && x < 980 && y >= 850 && y < 980) return color;
        const at = Math.max(0, Math.min(1, (Math.hypot(x - 400, y - 400) - 250) / blur));
        const v = Math.round(255 * at);
        return [v, v, v, 255];
      })?.main;
    for (const blur of [60, 100]) {
      const red = shadow(RED, blur);
      expect(red).toHaveLength(4);
      expect(red?.slice(0, 2)).toEqual(['#FFFFFF', '#000000']);
      expect(red).toContain('#D7263D');
      const navy = shadow(NAVY, blur);
      expect(navy?.some((color) => color.startsWith('#1') && color.endsWith('3D'))).toBe(true);
    }
    const twin: Color = [0x1e, 0x30, 0x55, 255];
    expect(areas([NAVY, 400], [twin, 300], [BLACK, 1000], [WHITE, 8300])?.main).toEqual([
      '#FFFFFF',
      '#000000',
      '#14213D',
    ]);
  });

  it('細い文字や、ざらつきのある画像の紺も、ロゴの色として入れる', () => {
    const expected = ['#FFFFFF', '#000000', '#14213D'];
    const mark = (x: number, y: number) => x < 400 && y < 300;
    // 白地に黒い印と、太さ 16 画素の紺の線
    const line: Paint = (x, y) =>
      mark(x, y) ? BLACK : y >= 500 && y < 916 && x < 800 && y % 100 < 16 ? NAVY : WHITE;
    expect(paint(1000, 1000, line)?.main).toEqual(expected);
    // 各成分に、標準偏差 5 くらいのばらつき
    let seed = 1;
    const random = () => {
      seed = (seed * 48271) % 2147483647;
      return seed / 2147483647;
    };
    const rough = (v: number) =>
      Math.max(0, Math.min(255, Math.round(v + (random() + random() + random() - 1.5) * 10)));
    const noisy = paint(1000, 1000, (x, y) => {
      const at = y >= 600 && y < 800 && x < 400;
      const [r, g, b] = mark(x, y) ? BLACK : at ? NAVY : WHITE;
      return [rough(r), rough(g), rough(b), 255];
    })?.main;
    expect(noisy).toHaveLength(3);
    const found = noisy?.[2] ?? '';
    const navy = [1, 3, 5].map((i) => Number.parseInt(found.slice(i, i + 2), 16));
    [0x14, 0x21, 0x3d].forEach((v, i) => {
      expect(Math.abs((navy[i] as number) - v)).toBeLessThanOrEqual(8);
    });
  });

  it('細かいしまの境の 1 画素の灰色は入れない', () => {
    const stripes: Paint = (x) =>
      x % 12 === 0 ? [128, 128, 128, 255] : x % 12 < 5 ? BLACK : WHITE;
    expect(paint(2400, 1200, stripes)?.main).toEqual(['#FFFFFF', '#000000']);
  });

  it('しま模様でも、どちらの色も読み取る', () => {
    expect(paint(1200, 1200, (x) => (x % 6 < 3 ? WHITE : RED))?.main.sort()).toEqual([
      '#D7263D',
      '#FFFFFF',
    ]);
    expect(paint(800, 800, (x) => (x % 4 === 1 ? RED : WHITE))?.main).toEqual([
      '#FFFFFF',
      '#D7263D',
    ]);
  });

  it('濃淡の違う紺と青は、別の色にする', () => {
    expect(areas([NAVY, 6000], [[0x1e, 0x3a, 0x5f, 255], 4000])?.main).toEqual([
      '#14213D',
      '#1E3A5F',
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

  it('四辺がグラデーションなら、まわりの色は無い', () => {
    const at: Paint = (x) => [255 - x / 8, 255 - x / 8, 255 - x / 8, 255];
    expect(paint(200, 100, at)?.edge).toBeUndefined();
  });

  it('全部透明なら null', () => {
    expect(paint(10, 10, () => CLEAR)).toBeNull();
  });

  it('大きな画像でも、広い順に返す', () => {
    const big: Paint = (x, y) => (x < 1500 && y < 700 ? RED : WHITE);
    expect(paint(1600, 900, big)).toEqual({ main: ['#D7263D', '#FFFFFF'] });
  });
});
