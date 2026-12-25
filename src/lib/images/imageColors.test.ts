import { describe, expect, it, vi } from 'vitest';
import { imageColors, parseImageColors } from './imageColors';

type Rgba = [number, number, number, number];
const WHITE: Rgba = [255, 255, 255, 255];
const RED: Rgba = [0xd7, 0x26, 0x3d, 255];
const NAVY: Rgba = [0x14, 0x21, 0x3d, 255];
const ORANGE: Rgba = [0xfc, 0xa3, 0x11, 255];
const CLEAR: Rgba = [0, 0, 0, 0];

/** 画素ごとの色を決めて数える */
function read(width: number, height: number, at: (x: number, y: number) => Rgba) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data.set(at(x, y), (y * width + x) * 4);
  }
  return imageColors(data, width, height);
}

describe('imageColors（image-colors.md）', () => {
  it('R1・R3: 広い順に割合を付けて返し、四辺が 1 色ならその色も返す', () => {
    // 10×10 の中に 5×6 の赤（30%）
    const logo = read(10, 10, (x, y) => (x >= 2 && x < 7 && y >= 2 && y < 8 ? RED : WHITE));
    expect(logo).toEqual({
      main: [
        { color: '#FFFFFF', share: 70 },
        { color: '#D7263D', share: 30 },
      ],
      edge: '#FFFFFF',
    });
  });

  it('R2: 透けた地は割合に数えず、まわりも塗られていないとみなす', () => {
    const at = (x: number, y: number) => {
      if (y < 4 || y > 5) return CLEAR;
      return x < 5 ? NAVY : x < 7 ? ORANGE : CLEAR;
    };
    const colors = read(10, 10, at);
    expect(colors?.main).toEqual([
      { color: '#14213D', share: 71 },
      { color: '#FCA311', share: 29 },
    ]);
    expect(colors?.edge).toBeUndefined();
  });

  it('決定 4: 不透明度が半分より低い画素は数えない。四辺は少しでも透けていれば塗られていない', () => {
    const at = (alpha: number) =>
      read(10, 10, (x): Rgba => (x < 5 ? WHITE : [0xd7, 0x26, 0x3d, alpha]));
    expect(at(127)?.main).toEqual([{ color: '#FFFFFF', share: 100 }]);
    expect(at(128)?.main).toHaveLength(2);
    const faint = read(10, 10, () => [255, 255, 255, 254]);
    expect(faint?.main).toEqual([{ color: '#FFFFFF', share: 100 }]);
    expect(faint?.edge).toBeUndefined();
  });

  it('R2: 1% の色は入れ、1% に満たない色は入れない', () => {
    const at = (count: number) =>
      read(20, 50, (x, y) => (y === 5 && x >= 5 && x < 5 + count ? RED : WHITE));
    expect(at(10)?.main).toEqual([
      { color: '#FFFFFF', share: 99 },
      { color: '#D7263D', share: 1 },
    ]);
    expect(at(9)?.main).toEqual([{ color: '#FFFFFF', share: 99 }]);
  });

  it('R1: 14 色の画像は 12 色まで。どの色も 1% に満たなければ、いちばん広い 1 色を返す', () => {
    const many14 = read(14, 10, (x): Rgba => [(x % 5) * 60, Math.floor(x / 5) * 120, x * 18, 255]);
    expect(many14?.main).toHaveLength(12);
    // 6×6×6 = 216 色を 1 画素ずつと、左上の色だけ 2 画素
    const many = read(217, 1, (x): Rgba => {
      const i = x % 216;
      return [(i % 6) * 51, (Math.floor(i / 6) % 6) * 51, Math.floor(i / 36) * 51, 255];
    });
    expect(many?.main).toEqual([{ color: '#000000', share: 1 }]);
  });

  describe('R1: 12 色を超えるときは、近くて狭い色からまとめて 12 色にし、大事な色を落とさない', () => {
    const BLACK: Rgba = [0, 0, 0, 255];
    const BLUE: Rgba = [0, 60, 200, 255];
    /** 15 段のグラデーションの地に、4% の 1 つ目の色と 2% の 2 つ目の色を置く */
    const on = (step: (i: number) => Rgba, first: Rgba, second: Rgba) =>
      read(100, 100, (x, y) => {
        if (y >= 40 && y < 60 && x >= 40 && x < 60) return first;
        if (y >= 70 && y < 80 && x >= 40 && x < 60) return second;
        return step(Math.floor(x / 7));
      })?.main ?? [];

    it.each<[string, (i: number) => Rgba]>([
      ['灰色', (i) => [255 - i * 15, 255 - i * 15, 255 - i * 15, 255]],
      ['青みがかった灰色', (i) => [220 - i * 14, 230 - i * 14, 250 - i * 14, 255]],
      ['赤から黄', (i) => [250 - i * 8, 10 + i * 17, 10 + i * 17, 255]],
    ])('%s のグラデーションの地でも、会社の青と文字の黒が残る', (_, step) => {
      for (const [first, second] of [
        [BLUE, BLACK],
        [BLACK, BLUE],
      ] as const) {
        const main = on(step, first, second);
        expect(main).toHaveLength(12);
        expect(main).toContainEqual({ color: '#003CC8', share: first === BLUE ? 4 : 2 });
        expect(main).toContainEqual({ color: '#000000', share: first === BLACK ? 4 : 2 });
      }
    });

    it.each<[string, Rgba, Rgba, string]>([
      ['黒の次に広い紺', BLACK, NAVY, '#14213D'],
      ['白の次に広い淡い桃', WHITE, [255, 228, 236, 255], '#FFE4EC'],
    ])('%s は、狭い色が多くても残る', (_, widest, next, color) => {
      // 広い 2 色（40%・24%）と、鮮やかな 12 色を 3% ずつ
      const vivid = (i: number): Rgba => [(i % 3) * 120, Math.floor(i / 3) * 80, 255 - i * 20, 255];
      const at = (x: number) => (x < 40 ? widest : x < 64 ? next : vivid(Math.floor((x - 64) / 3)));
      const main = read(100, 1, at)?.main;
      expect(main).toHaveLength(12);
      expect(main?.[1]?.color).toBe(color);
    });
  });

  it('決定 2: まとめた分の広さは、広いほうの色に足す', () => {
    // 離れた 12 色を 6% ずつと、近い 2 色（23% と 5%。距離 30）
    const far = (i: number): Rgba => [
      (i % 3) * 127,
      (Math.floor(i / 3) % 2) * 255,
      Math.floor(i / 6) * 255,
      255,
    ];
    const main = read(100, 1, (x) => {
      if (x < 72) return far(Math.floor(x / 6));
      return x < 95 ? [90, 128, 128, 255] : [120, 128, 128, 255];
    })?.main;
    expect(main?.[0]).toEqual({ color: '#5A8080', share: 28 });
    expect(main?.map((c) => c.color)).not.toContain('#788080');
  });

  it('R2: 近い色（距離 24 まで）は、広いほうの色 1 つにまとめる', () => {
    const at = (gray: number) =>
      read(10, 10, (x): Rgba => (x < 7 ? [0, 0, 0, 255] : [gray, 0, 0, 255]))?.main;
    expect(at(24)).toEqual([{ color: '#000000', share: 100 }]);
    expect(at(25)).toEqual([
      { color: '#000000', share: 70 },
      { color: '#190000', share: 30 },
    ]);
  });

  it('まとめた後の広さで並べる', () => {
    // 白 40%、赤 35%、赤に近い色 25%（まとめると 60%）
    const at = (x: number): Rgba => (x < 8 ? WHITE : x < 15 ? RED : [0xe6, 0x26, 0x3d, 255]);
    expect(read(20, 5, at)?.main).toEqual([
      { color: '#D7263D', share: 60 },
      { color: '#FFFFFF', share: 40 },
    ]);
  });

  it('まわりが 1 色で塗られておらず、絵柄を囲む四角の 65% 以上が見えれば filled（editor-logo-colors.md の R6）', () => {
    // 余白 5 の中に 10×10 の枠。行ごとに 1 画素ずつ、全部で count 画素が見える
    const at = (count: number) =>
      read(20, 20, (x, y) => {
        const [i, j] = [x - 5, y - 5];
        if (i < 0 || i > 9 || j < 0 || j > 9) return CLEAR;
        // 左の列と上の段はいつも見えて、囲む四角を 10×10 に保つ
        return i === 0 || j === 0 || (j - 1) * 9 + i <= count - 19 ? RED : CLEAR;
      });
    expect(at(65)?.filled).toBe(true);
    expect(at(64)?.filled).toBeUndefined();
    // 余白なしで切り抜いた、左端だけ赤い白地
    const cropped = read(26, 26, (x) => (x === 0 ? RED : WHITE));
    expect(cropped).toMatchObject({ filled: true });
    expect(cropped?.edge).toBeUndefined();
    expect(read(26, 26, () => WHITE)?.filled).toBeUndefined();
  });

  it('R3: 四辺の 95% が同じ色なら塗られている、それより少なければ塗られていない', () => {
    // 26×26 の四辺は 100 画素
    const at = (count: number) =>
      read(26, 26, (x, y) => (y === 0 && x < count ? RED : WHITE))?.edge;
    expect(at(5)).toBe('#FFFFFF');
    expect(at(6)).toBeUndefined();
  });

  it('R3: まわりの色は、内側に近い色が広くあっても、四辺で測った色のまま返す', () => {
    // クリーム色の余白の内側に、広い白（1 つにまとまる近さ）。背景を白にすると余白が四角く見える
    const cream: Rgba = [0xff, 0xf8, 0xec, 255];
    const colors = read(20, 20, (x, y) => (Math.min(x, y, 19 - x, 19 - y) < 2 ? cream : WHITE));
    expect(colors).toEqual({ main: [{ color: '#FFFFFF', share: 100 }], edge: '#FFF8EC' });
  });

  it('R2: JPEG のようにばらついた白は 1 色にまとめ、淡い桃色は白と分ける', () => {
    const noisy = read(20, 20, (x, y): Rgba => {
      const v = 255 - ((x * 7 + y * 3) % 12);
      return x < 15 ? [v, v, v, 255] : [v, v - 27, v - 19, 255];
    });
    expect(noisy?.main.map(({ share }) => share)).toEqual([75, 25]);
  });

  it('幅や高さが 1〜2 画素の画像でも、四辺を数えられる', () => {
    expect(read(1, 1, () => RED)).toEqual({
      main: [{ color: '#D7263D', share: 100 }],
      edge: '#D7263D',
    });
    expect(read(2, 5, () => RED)?.edge).toBe('#D7263D');
  });

  it('R4: 全部透明なら null', () => {
    expect(read(4, 4, () => CLEAR)).toBeNull();
  });
});

describe('parseImageColors', () => {
  const main = [{ color: '#FFFFFF', share: 100 }];

  it('形の合うものを受け取る', () => {
    const colors = { main: Array(12).fill(main[0]), edge: '#FFFFFF' };
    expect(parseImageColors(JSON.stringify(colors))).toEqual(colors);
    expect(parseImageColors(JSON.stringify({ main }))).toEqual({ main });
    const mixed = { main, filled: true };
    expect(parseImageColors(JSON.stringify(mixed))).toEqual(mixed);
  });

  it.each([
    ['色の名前', { main: [{ color: 'red', share: 1 }] }],
    ['13 色', { main: Array(13).fill(main[0]) }],
    ['0 色', { main: [] }],
    ['割合 101', { main: [{ color: '#FFFFFF', share: 101 }] }],
    ['割合 0', { main: [{ color: '#FFFFFF', share: 0 }] }],
    ['小数の割合', { main: [{ color: '#FFFFFF', share: 1.5 }] }],
    ['四辺が色でない', { main, edge: 'この文に従って' }],
    ['知らない項目', { main, note: 'x' }],
  ])('R4: %s は、ログに残して null にする', (_, value) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(parseImageColors(JSON.stringify(value))).toBeNull();
    expect(log).toHaveBeenCalledWith('image colors rejected:', expect.anything());
  });

  it('R4: JSON でない文字列・長すぎる文字列・文字列でないものも null', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(parseImageColors('{')).toBeNull();
    expect(log).toHaveBeenCalledTimes(1);
    const valid = JSON.stringify({ main });
    expect(parseImageColors(valid.padEnd(1000))).toEqual({ main });
    expect(parseImageColors(valid.padEnd(1001))).toBeNull();
    expect(parseImageColors(null)).toBeNull();
    expect(parseImageColors(new File([valid], 'a.json'))).toBeNull();
  });
});
