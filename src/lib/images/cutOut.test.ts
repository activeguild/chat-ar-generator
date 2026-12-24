import { describe, expect, it } from 'vitest';
import { cutOut } from './cutOut';

type Rgba = [number, number, number, number];
const WHITE: Rgba = [255, 255, 255, 255];
const BLACK: Rgba = [0, 0, 0, 255];
const RED: Rgba = [200, 0, 0, 255];
const CLEAR: Rgba = [0, 0, 0, 0];
const COLORS: Record<string, Rgba> = {
  '.': WHITE,
  '#': BLACK,
  R: RED,
  ' ': CLEAR,
  // 白と黒が半分ずつ混ざった縁
  g: [128, 128, 128, 255],
  // クリーム色（白との差 35）
  c: [255, 248, 220, 255],
};

/** 文字 1 つを 1 画素とする絵 */
function picture(rows: string[], colors: Record<string, Rgba> = {}) {
  const all = { ...COLORS, ...colors };
  const width = (rows[0] as string).length;
  const data = new Uint8ClampedArray(rows.flatMap((row) => [...row].flatMap((c) => all[c] ?? [])));
  expect(data).toHaveLength(width * rows.length * 4);
  const at = (x: number, y: number) => [
    ...data.subarray((y * width + x) * 4, (y * width + x + 1) * 4),
  ];
  const alphas = () =>
    rows.map((_, y) => [...(rows[0] as string)].map((_c, x) => at(x, y)[3] as number));
  return { data, width, height: rows.length, at, alphas };
}
const cut = (p: ReturnType<typeof picture>, all = false) => cutOut(p.data, p.width, p.height, all);

describe('cutOut（image-cutout.md）', () => {
  it('R2: 縁につながった背景の色だけを透明にし、絵の色は変えない', () => {
    const p = picture(['.....', '.###.', '.###.', '.###.', '.....']);
    expect(cut(p)).toBe('done');
    expect(p.alphas()).toEqual([
      [0, 0, 0, 0, 0],
      [0, 255, 255, 255, 0],
      [0, 255, 255, 255, 0],
      [0, 255, 255, 255, 0],
      [0, 0, 0, 0, 0],
    ]);
    expect(p.at(2, 2)).toEqual(BLACK);
    expect(p.at(1, 1)).toEqual(BLACK);
  });

  it('R2: 白でない地も、JPEG のように少しずつ色がずれていても透明にする', () => {
    const p = picture(['.,:.', '.RR.', ',RR:', '.:,.'], {
      '.': [0, 176, 80, 255],
      ',': [10, 166, 92, 255],
      ':': [2, 190, 70, 255],
    });
    expect(cut(p)).toBe('done');
    expect(p.alphas()).toEqual([
      [0, 0, 0, 0],
      [0, 255, 255, 0],
      [0, 255, 255, 0],
      [0, 0, 0, 0],
    ]);
  });

  it('決定 4: 縁のいちばん多い色を背景とみなす（左上の角に絵が付いていてもよい）', () => {
    const p = picture(['RR...', 'RR...', '.....']);
    expect(cut(p)).toBe('done');
    expect(p.alphas()).toEqual([
      [255, 255, 0, 0, 0],
      [255, 255, 0, 0, 0],
      [0, 0, 0, 0, 0],
    ]);
  });

  it('決定 8: 絵から離れた、背景に近い色の 8 画素までの点は透明にする', () => {
    const dust = (rows: string[], color: Rgba) => {
      const p = picture(rows, { d: color });
      cut(p);
      return p.alphas().flat();
    };
    const spot = ['.......', '.dd..#.', '.dd....', '...dd..', '...dd..', '.......'];
    // 斜めにつながった 8 画素。背景との差 48 まで
    expect(dust(spot, [207, 255, 255, 255]).filter((a) => a > 0)).toEqual([255]);
    expect(dust(spot, [206, 255, 255, 255]).filter((a) => a > 0)).toHaveLength(9);
    const large = spot.with(2, '.ddd...');
    expect(dust(large, [207, 255, 255, 255]).filter((a) => a > 0)).toHaveLength(10);
    // 絵に付いているものは絵の一部
    const joined = ['.....', '.#d..', '.....'];
    expect(dust(joined, [207, 255, 255, 255]).filter((a) => a > 0)).toHaveLength(2);
  });

  it('決定 4: 差が 24 までは背景、25 からは絵とみなす', () => {
    const block = ['.....', '.aaa.', '.aaa.', '.aaa.', '.....', '.###.', '.....'];
    const near = picture(block, { a: [231, 255, 255, 255] });
    expect(cut(near)).toBe('done');
    expect(near.at(2, 2)[3]).toBe(0);
    const off = picture(block, { a: [230, 255, 255, 255] });
    expect(cut(off)).toBe('done');
    expect(off.at(2, 2)).toEqual([230, 255, 255, 255]);
    expect(off.at(1, 1)).toEqual([230, 255, 255, 255]);
  });

  it('R3・R5: 囲まれた所は残し、「囲まれた所も」では透明にする', () => {
    const ring = ['.....', '.###.', '.#.#.', '.###.', '.....'];
    const outside = picture(ring);
    expect(cut(outside)).toBe('done');
    expect(outside.at(2, 2)).toEqual(WHITE);
    const all = picture(ring);
    expect(cut(all, true)).toBe('done');
    expect(all.at(2, 2)[3]).toBe(0);
    expect(all.at(1, 1)).toEqual(BLACK);
  });

  it('R3: 角だけでつながる所は、つながっているとみなさない', () => {
    const p = picture(['....', '.#..', '#.#.', '.#..', '....'].map((r) => `.${r}.`));
    expect(cut(p)).toBe('done');
    expect(p.at(2, 2)).toEqual(WHITE);
  });

  it('R4: 背景と混ざった縁は、混ざった割合だけ透かして絵の色に戻す', () => {
    const p = picture([
      '.......',
      '.ggggg.',
      '.g###g.',
      '.g###g.',
      '.g###g.',
      '.ggggg.',
      '.......',
    ]);
    expect(cut(p)).toBe('done');
    expect(p.at(1, 3)).toEqual([0, 0, 0, 127]);
    expect(p.at(1, 1)).toEqual([0, 0, 0, 127]);
    expect(p.at(2, 2)).toEqual(BLACK);
    expect(p.at(3, 3)).toEqual(BLACK);
  });

  it('R4: 混ざった画素が 2 つ続いていても、どちらも透かす', () => {
    const p = picture(['......', ...Array(4).fill('.ab##.'), '......'], {
      a: [204, 204, 204, 255],
      b: [102, 102, 102, 255],
    });
    expect(cut(p)).toBe('done');
    expect(p.at(1, 2)).toEqual([0, 0, 0, 51]);
    expect(p.at(2, 2)).toEqual([0, 0, 0, 153]);
    expect(p.at(3, 2)).toEqual(BLACK);
  });

  it('R4: 別の色の絵は、背景に近い明るさでも透かさない', () => {
    // 黒い輪郭（1 画素）の内側のクリーム色と、赤の外側の黄色
    const p = picture(['......', '.####.', '.#cc#.', '.#cc#.', '.####.', '......']);
    expect(cut(p)).toBe('done');
    expect(p.at(2, 2)).toEqual(COLORS.c);
    const q = picture(['......', '.yyyy.', '.yRRy.', '.yyyy.', '......'], {
      y: [255, 230, 90, 255],
    });
    expect(cut(q)).toBe('done');
    expect(q.at(1, 2)).toEqual([255, 230, 90, 255]);
  });

  it('R4: 色の付いた細いふちの内側に濃い絵があっても、ふちの縁はふちの色で透かす', () => {
    // 白と黄色が半分ずつ混ざった縁・黄色のふち 1 画素・黒い絵
    const rows = ['.......', '.mmmmm.', '.myyym.', '.my#ym.', '.myyym.', '.mmmmm.', '.......'];
    const p = picture(rows, { m: [255, 238, 173, 255], y: [255, 220, 90, 255] });
    expect(cut(p)).toBe('done');
    for (const [x, y] of [
      [1, 3],
      [2, 1],
    ] as const) {
      expect(p.at(x, y).slice(0, 3)).toEqual([255, 220, 90]);
      expect(Math.abs((p.at(x, y)[3] as number) - 127)).toBeLessThanOrEqual(2);
    }
    expect(p.at(2, 3)).toEqual([255, 220, 90, 255]);
    expect(p.at(3, 3)).toEqual(BLACK);
  });

  it('R4: 背景より明るい白いふちは、黒い絵のとなりでも残す（グレーの地）', () => {
    const p = picture(['______', '_...._', '_.##._', '_.##._', '_...._', '______'], {
      _: [217, 217, 217, 255],
    });
    expect(cut(p)).toBe('done');
    expect(p.at(0, 0)[3]).toBe(0);
    expect(p.at(1, 2)).toEqual(WHITE);
    expect(p.at(1, 1)).toEqual(WHITE);
  });

  it('R4: 元から半透明の縁は、その割合に重ねて透かす。元から透明な所は透明のまま', () => {
    const p = picture([' .....', '.hhhh.', '.h##h.', '.h##h.', '.hhhh.', '......'], {
      h: [128, 128, 128, 128],
    });
    expect(cut(p)).toBe('done');
    expect(p.at(1, 2)).toEqual([0, 0, 0, 64]);
    expect(p.at(0, 0)[3]).toBe(0);
  });

  it('R7: 縁の半分より多くが透明なら「すでに透明」。画素は変えない', () => {
    // 縁は 10 画素。ちょうど半分は断らない
    const p = picture(['  ..', ' ##.', '  ..']);
    expect(cut(p)).toBe('done');
    expect(p.alphas()).toEqual([
      [0, 0, 0, 0],
      [0, 255, 255, 0],
      [0, 0, 0, 0],
    ]);
    const q = picture(['  ..', ' ## ', '  ..']);
    const same = q.data.slice();
    expect(cut(q)).toBe('clear');
    expect(q.data).toEqual(same);
  });

  it('R7 境界: 縁のちょうど半分が背景の色なら透明にし、1 画素少なければ断る', () => {
    const colors: Record<string, Rgba> = { b: [0, 0, 255, 255], y: [255, 255, 0, 255] };
    // 縁は 10 画素
    const half = picture(['....', '.R#b', 'yyRR'], colors);
    expect(cut(half)).toBe('done');
    const less = picture(['...b', '.R#b', 'yyRR'], colors);
    const before = less.data.slice();
    expect(cut(less)).toBe('mixed');
    expect(less.data).toEqual(before);
  });

  it('R7: 全部が背景の色なら断る（1 画素の画像も）', () => {
    const p = picture(['...', '...', '...']);
    expect(cut(p)).toBe('empty');
    expect(p.at(1, 1)).toEqual(WHITE);
    expect(cut(picture(['.']))).toBe('empty');
  });
});
