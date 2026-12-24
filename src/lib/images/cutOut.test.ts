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
const cut = (p: ReturnType<typeof picture>, options: { all?: boolean; jpeg?: boolean } = {}) =>
  cutOut(p.data, p.width, p.height, { all: false, jpeg: false, ...options });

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

  it('決定 8: JPEG では、絵から離れた、背景に近い色の 8 画素までの点は透明にする', () => {
    const kept = (rows: string[], colors: Record<string, Rgba>, jpeg = true) => {
      const p = picture(rows, colors);
      cut(p, { jpeg });
      return p
        .alphas()
        .flat()
        .filter((a) => a > 0).length;
    };
    // 斜めにつながった 8 画素。絵からは 4 画素より離す（近いものは、にじみとして別に消す）
    const spot = [
      '...........',
      '.dd........',
      '.dd......#.',
      '...dd......',
      '...dd......',
      '...........',
    ];
    // 背景との差 48 まで
    expect(kept(spot, { d: [207, 255, 255, 255] })).toBe(1);
    expect(kept(spot, { d: [206, 255, 255, 255] })).toBe(9);
    expect(kept(spot.with(2, '.ddd.....#.'), { d: [207, 255, 255, 255] })).toBe(10);
    // PNG には記録のノイズが無いので、小さな点も絵
    expect(kept(spot, { d: [207, 255, 255, 255] }, false)).toBe(9);
    // 絵に付いているものは絵の一部
    const gray: Record<string, Rgba> = { '.': [200, 200, 200, 255], d: [240, 240, 240, 255] };
    expect(kept(['.....', '.#d..', '.....'], gray)).toBe(2);
    expect(kept(['.....', '.#.d.', '.....'], gray)).toBe(1);
  });

  it('決定 4: 差が 24 までは背景、25 からは絵とみなす', () => {
    const rows = ['.........', '.aaa.....', '.aaa.....', '.aaa...#.', '.........'];
    const near = picture(rows, { a: [231, 255, 255, 255] });
    expect(cut(near)).toBe('done');
    expect(near.at(2, 2)[3]).toBe(0);
    const off = picture(rows, { a: [230, 255, 255, 255] });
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
    expect(cut(all, { all: true })).toBe('done');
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
    expect(p.at(3, 1)).toEqual([0, 0, 0, 127]);
    expect(p.at(2, 2)).toEqual(BLACK);
    expect(p.at(3, 3)).toEqual(BLACK);
  });

  it('決定 8: JPEG では、絵の色の薄いにじみは、絵から 3 画素まで透明にする', () => {
    // 赤が 1〜2 割にじんだ色（白との差 47・41・35・29）。背景とみなす差 24 より遠い
    const bleed = (v: number): Rgba => [255 - Math.round((255 - v) / 8), v, v, 255];
    const colors = {
      r: [230, 20, 20, 255],
      1: bleed(208),
      2: bleed(214),
      3: bleed(220),
    } satisfies Record<string, Rgba>;
    const p = picture(['.........', '.321rrr..', '.321rrr..', '.........'], colors);
    expect(cut(p, { jpeg: true })).toBe('done');
    expect(p.alphas()[1]).toEqual([0, 0, 0, 0, 255, 255, 255, 0, 0]);
    // PNG では絵として残す
    const png = picture(['.........', '.321rrr..', '.321rrr..', '.........'], colors);
    expect(cut(png)).toBe('done');
    expect(png.alphas()[1]?.filter((a) => a > 0)).toHaveLength(6);
    // 8 画素までの点（決定 8 の b）に数えられないよう、縦に長くする
    const q = picture(['..........', ...Array(9).fill('.4321rrr..'), '..........'], {
      ...colors,
      4: bleed(226),
    });
    expect(cut(q, { jpeg: true })).toBe('done');
    // 赤から 4 画素目は、にじみとみなさない
    expect(q.at(1, 5)[3]).toBeGreaterThan(200);
  });

  it('決定 8: JPEG で色がずれた縁も、混ざった色とみなして透かす', () => {
    // 白と赤が半分ずつなら (243,138,138)。青が 35 ずれている
    const p = picture(['.....', '.eee.', '.err.', '.err.', '.....'], {
      e: [243, 138, 173, 255],
      r: [230, 20, 20, 255],
    });
    expect(cut(p, { jpeg: true })).toBe('done');
    expect(p.at(1, 3).slice(0, 3)).toEqual([230, 20, 20]);
    expect(p.at(1, 3)[3]).toBeGreaterThan(90);
    expect(p.at(1, 3)[3]).toBeLessThan(140);
  });

  it.each<[string, Rgba, number]>([
    ['灰色', [128, 128, 128, 255], 2],
    ['クリーム色', [255, 248, 220, 255], 2],
    ['クリーム色', [255, 248, 220, 255], 3],
    ['薄い灰色', [215, 215, 215, 255], 3],
  ])('決定 6: 濃い絵を囲む平らなふち（%s %j・%i 画素）は、ふちのまま残す', (_, color, width) => {
    const size = 2 * width + 4;
    const rows = Array.from({ length: size }, (_y, y) =>
      Array.from({ length: size }, (_x, x) => {
        const edge = Math.min(x, y, size - 1 - x, size - 1 - y);
        return edge === 0 ? '.' : edge <= width ? 'f' : '#';
      }).join(''),
    );
    const p = picture(rows, { f: color });
    expect(cut(p)).toBe('done');
    expect(
      p
        .alphas()
        .flat()
        .filter((a) => a === 255),
    ).toHaveLength((size - 2) ** 2);
    expect(p.at(1, 1)).toEqual(color);
    expect(p.at(width, width)).toEqual(color);
  });

  it('決定 6: 斜めの細い輪郭の内側の淡い色は、輪郭の色に変えない', () => {
    const rows = ['.......', '...#...', '..#k#..', '.#kkk#.', '..#k#..', '...#...', '.......'];
    for (const k of [
      [255, 180, 190, 255],
      [255, 248, 220, 255],
    ] satisfies Rgba[]) {
      const p = picture(rows, { k });
      expect(cut(p)).toBe('done');
      for (const [x, y] of [
        [3, 2],
        [2, 3],
        [3, 3],
        [4, 3],
        [3, 4],
      ] as const) {
        expect(p.at(x, y)).toEqual(k);
      }
    }
  });

  it('R3・決定 8: JPEG の薄い輪郭がにじみとして消えても、囲まれた所は残す', () => {
    const rows = [
      '...........',
      '.nnnnnnnnn.',
      '.n.......n.',
      '.n.......n.',
      '.n...#...n.',
      '.n.......n.',
      '.n.......n.',
      '.nnnnnnnnn.',
      '...........',
    ];
    const p = picture(rows, { n: [215, 215, 215, 255] });
    expect(cut(p, { jpeg: true })).toBe('done');
    expect(p.at(3, 3)).toEqual(WHITE);
    expect(p.at(2, 2)).toEqual(WHITE);
  });

  it('決定 8: JPEG では、混ざった割合が 4 分の 1 までは消し、超えたら透かして残す', () => {
    // 地 200 と絵 20。差 45 が 4 分の 1
    const mixed = (v: number) => {
      const p = picture(['______', '_mRR__', '______'], {
        _: [200, 200, 200, 255],
        m: [v, v, v, 255],
        R: [20, 20, 20, 255],
      });
      expect(cut(p, { jpeg: true })).toBe('done');
      return p.at(1, 1)[3] as number;
    };
    expect(mixed(155)).toBe(0);
    expect(mixed(154)).toBeGreaterThan(60);
  });

  it('決定 6: 丸い絵を囲む 2 画素の平らなふちも、途切れずに残す', () => {
    const size = 25;
    const far = (x: number, y: number) => Math.hypot(x - 12, y - 12);
    const rows = Array.from({ length: size }, (_y, y) =>
      Array.from({ length: size }, (_x, x) =>
        far(x, y) <= 8 ? '#' : far(x, y) <= 10.5 ? 'f' : '.',
      ).join(''),
    );
    for (const f of [
      [128, 128, 128, 255],
      [215, 215, 215, 255],
    ] satisfies Rgba[]) {
      const p = picture(rows, { f });
      expect(cut(p)).toBe('done');
      const rim = rows.flatMap((row, y) =>
        [...row].flatMap((c, x) => (c === 'f' ? [p.at(x, y)] : [])),
      );
      expect(rim.filter((color) => color.join() !== f.join())).toEqual([]);
    }
  });

  it('決定 6: 平らなふちかを、画像の反対側の端の色で決めない', () => {
    const rows = ['.......#', 'g......#', 'g#.....#', '##.....#', '##.....#'];
    const p = picture(rows);
    const q = picture(rows.map((row) => `${row.slice(0, -1)}.`));
    expect(cut(p)).toBe('done');
    expect(cut(q)).toBe('done');
    expect(p.at(0, 1)).toEqual(q.at(0, 1));
    const flip = picture(rows.map((row) => [...row].reverse().join('')));
    expect(cut(flip)).toBe('done');
    expect(flip.at(7, 1)).toEqual(p.at(0, 1));
  });

  it('決定 8: JPEG で、にじみだけに囲まれていた背景の色の 32 画素までのかたまりは消す', () => {
    // 上の 1 画素だけがにじみの、黒い囲み。中は 16×2 画素と、それより 1 画素多いもの
    const box = (extra: string) => [
      '....................',
      `.#n${'#'.repeat(16)}.`,
      `.#${'.'.repeat(16)}#.`,
      `.#${'.'.repeat(16)}#.`,
      `.#${extra}${'#'.repeat(16)}.`,
      `.${'#'.repeat(18)}.`,
      '....................',
    ];
    const inside = (extra: string, jpeg = true) => {
      const p = picture(box(extra), { n: [215, 215, 215, 255] });
      expect(cut(p, { jpeg })).toBe('done');
      return p.at(9, 3);
    };
    expect(inside('#')[3]).toBe(0);
    expect(inside('.')).toEqual(WHITE);
    expect(inside('#', false)).toEqual(WHITE);
  });

  it('決定 8: JPEG でも、3 画素続く平らな薄い色の面は、濃い絵の近くでも欠けさせない', () => {
    const rows = [
      '...........',
      ...Array(3).fill('.nnnnnnnnn.'),
      ...Array(2).fill('.nnn###nnn.'),
      ...Array(3).fill('.nnnnnnnnn.'),
      '...........',
    ];
    const p = picture(rows, { n: [215, 215, 215, 255] });
    expect(cut(p, { jpeg: true })).toBe('done');
    expect(
      p
        .alphas()
        .flat()
        .filter((a) => a === 255),
    ).toHaveLength(72);
  });

  it('決定 8: JPEG で、小さなかたまりを消して縁に出た、内側のにじみも消す', () => {
    const p = picture(['..........', '.#n######.', '.#.....l#.', '.########.', '..........'], {
      n: [215, 215, 215, 255],
      l: [220, 220, 220, 255],
    });
    expect(cut(p, { jpeg: true })).toBe('done');
    expect(p.alphas()[2]).toEqual([0, 255, 0, 0, 0, 0, 0, 0, 255, 0]);
  });

  it('決定 6: 内側の無い細い線は、線の濃い画素の色で透かす', () => {
    const p = picture(['.....', '.g#..', '.g#..', '.g#..', '.....']);
    expect(cut(p)).toBe('done');
    expect(p.at(1, 2)).toEqual([0, 0, 0, 127]);
    expect(p.at(2, 2)).toEqual(BLACK);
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

  it('R7 境界: 縁の alpha は 16 から不透明とみなす', () => {
    const faint = (alpha: number) =>
      cut(picture(['fff', 'f#f', 'fff'], { f: [255, 255, 255, alpha] }));
    expect(faint(15)).toBe('clear');
    expect(faint(16)).toBe('done');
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
