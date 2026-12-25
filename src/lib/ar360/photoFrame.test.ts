import { describe, expect, it } from 'vitest';
import { drawFrame, frameColors, frameLayout, framePieces } from '../../../runtime/photo-frame.js';
import { PHOTO_FRAMES } from './config';

/** WCAG のコントラスト比 */
function contrast(a: string, b: string) {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

const lp = { buttonColor: '#d23b5b', buttonTextColor: '#fff0f0' };

describe('frameLayout（写真に枠を継ぎ足した紙の大きさ）', () => {
  it('「なし」で文字も無ければ、画面の描画と同じ大きさ', () => {
    expect(frameLayout(780, 1688, 'none', 0)).toMatchObject({
      x: 0,
      y: 0,
      width: 780,
      height: 1688,
    });
  });

  it('「なし」で文字があれば、いままでどおり帯の高さだけ下に伸ばし、文字を帯の中央に置く', () => {
    expect(frameLayout(780, 1688, 'none', 112)).toEqual({
      x: 0,
      y: 0,
      width: 780,
      height: 1800,
      captionY: 1744,
    });
  });

  it.each(PHOTO_FRAMES.filter((f) => f !== 'none' && f !== 'instant'))(
    '%s は、四方に短い辺の 6%% のふちを足す',
    (frame) => {
      const paper = { x: 47, y: 47, width: 874, height: 1782 };
      expect(frameLayout(780, 1688, frame, 0)).toMatchObject(paper);
      // 横長でも短い辺で決まる
      expect(frameLayout(1688, 780, frame, 0)).toMatchObject({ width: 1782, height: 874 });
    },
  );

  it('instant は、下のふちだけ短い辺の 22% にする', () => {
    expect(frameLayout(780, 1688, 'instant', 0)).toMatchObject({
      x: 47,
      y: 47,
      width: 874,
      height: 1907,
    });
  });

  it('文字があれば、下のふちを文字の帯に線と離す幅を足した高さまで広げ、ふちの中央に置く', () => {
    const bottom = 112 + 35;
    expect(frameLayout(780, 1688, 'gold', 112)).toMatchObject({
      height: 47 + 1688 + bottom,
      captionY: 47 + 1688 + bottom / 2,
    });
    // instant の下のふちは、もとから足りている
    expect(frameLayout(780, 1688, 'instant', 112)).toMatchObject({ height: 1907 });
    // 文字と日付の 2 行（photo-date.md）では足りないので、ほかの枠と同じ高さまで広げる
    for (const frame of ['gold', 'instant']) {
      expect(frameLayout(780, 1688, frame, 154)).toMatchObject({ height: 1924 });
    }
  });
});

const COLORS: Record<string, { ground: string; text: string }> = {
  // うすい桃色・うすい水色・うすい桃色に濃い文字、紺に白い文字
  sakura: { ground: '#fff1f5', text: '#6b2038' },
  snow: { ground: '#dcebf8', text: '#173a5c' },
  hearts: { ground: '#ffeef2', text: '#6b1a33' },
  stars: { ground: '#141b3d', text: '#ffffff' },
  // 生成りに濃い茶、濃い紫に白、ごくうすい水色に紺
  maple: { ground: '#fff5e6', text: '#5e2210' },
  halloween: { ground: '#2a1745', text: '#ffffff' },
  seigaiha: { ground: '#f1f6fb', text: '#17395a' },
  balloons: { ground: '#eef8ff', text: '#17395a' },
};

describe('frameColors（枠の地と文字の色）', () => {
  it('「なし」の帯と「ボタンの色」は、LP の開始ボタンの色', () => {
    const colors = { ground: lp.buttonColor, text: lp.buttonTextColor };
    expect(frameColors('none', lp)).toEqual(colors);
    expect(frameColors('color', lp)).toEqual(colors);
  });

  it('ほかの枠は、ボタンの色によらず読める濃い色の文字', () => {
    for (const frame of ['white', 'instant', 'confetti']) {
      expect(frameColors(frame, lp)).toEqual({ ground: '#ffffff', text: '#2b2b2b' });
    }
    expect(frameColors('gold', lp)).toEqual({ ground: '#fffaf0', text: '#5c4413' });
  });

  it.each(Object.keys(COLORS))(
    '%s は、ボタンの色によらない地の色で、文字との比が 7 以上（photo-frame-season.md・photo-frame-occasions.md の R2）',
    (frame) => {
      const { ground, text } = frameColors(frame, lp);
      expect({ ground, text }).toEqual(COLORS[frame]);
      expect(frameColors(frame, { buttonColor: '#000000', buttonTextColor: '#000000' })).toEqual({
        ground,
        text,
      });
      expect(contrast(ground, text)).toBeGreaterThanOrEqual(7);
    },
  );
});

// 文字は、下のふちの中央に短い辺の 5.5% の大きさで入る
const captionTop = (paper: { captionY: number }, short: number) =>
  paper.captionY - (short * 0.055) / 2;

// 874×1782 の紙の 1・2・146 番目
const CONFETTI_BEFORE = [
  { x: 21.84, y: 26.44, angle: 2.08, small: false, color: '#ffb400' },
  { x: 21.84, y: 1765, angle: 1.42, small: false, color: '#2ec4b6' },
  { x: 848.51, y: 1741.74, angle: 1.17, small: false, color: '#ffb400' },
];

type Paper = ReturnType<typeof frameLayout>;

// 間隔を等分して、絵柄を重ねずに並べる枠
const PLACED = ['sakura', 'snow', 'hearts', 'stars', 'maple', 'halloween', 'balloons'];
const SCATTERED = ['confetti', ...PLACED];

describe('framePieces（ふちに散らす絵柄）', () => {
  // 正方形から 21:9 までの、縦長と横長。端数の出方で隅の並びが変わるので、細かく変える
  const sizes: [number, number][] = Array.from({ length: 79 }, (_, i) => 390 + i * 7).flatMap(
    (long) => [
      [390, long],
      [long, 390],
    ],
  );
  sizes.push([780, 1328], [1688, 780], [1280, 720], [1920, 1080], [2560, 1440]);

  /** 帯の高さと、帯の中心から文字の下端まで（文字の大きさに対する倍率）。文字だけの 1 行と、日付もある 2 行（photo-date.md） */
  const LINES = [undefined, { band: 2.6, below: 0.5 }, { band: 3.6, below: 1 }];

  /** 条件に合わない絵柄がある写真の大きさ。lines は文字と日付（無ければ undefined） */
  const failing = (
    frame: string,
    bad: (paper: Paper, short: number, lines: (typeof LINES)[number]) => boolean,
  ) =>
    sizes.flatMap(([width, height]) =>
      LINES.flatMap((lines) => {
        const short = Math.min(width, height);
        const paper = frameLayout(
          width,
          height,
          frame,
          lines ? Math.round(short * 0.055 * lines.band) : 0,
        );
        return bad(paper, short, lines) ? [`${width}×${height} 帯${lines?.band}`] : [];
      }),
    );

  it.each(SCATTERED)('%s は、四辺すべてに散らし、紙からも写真・文字にもはみ出さない', (frame) => {
    const bad = failing(frame, (paper, short, lines) => {
      const bottomEdge = lines
        ? paper.height - (paper.captionY + short * 0.055 * lines.below)
        : paper.x;
      const sides = new Set<string>();
      const inside = framePieces(paper.width, paper.height, short, frame).every(
        ({ x, y, radius }) => {
          const edges: [string, number][] = [
            ['上', y],
            ['左', x],
            ['右', paper.width - x],
            ['下', paper.height - y],
          ];
          const [side, depth] = edges.sort((a, b) => a[1] - b[1])[0] as [string, number];
          sides.add(side);
          // 隅の絵柄は 2 つの辺に近いので、紙の端はいちばん近い辺だけ、写真はその辺の側だけを見る
          return depth - radius > 0 && depth + radius < (side === '下' ? bottomEdge : paper.x);
        },
      );
      return !inside || sides.size !== 4;
    });
    expect(bad).toEqual([]);
  });

  it.each(PLACED)('%s は、隣の絵柄と重ならない', (frame) => {
    const bad = failing(frame, (paper, short) => {
      const pieces = framePieces(paper.width, paper.height, short, frame);
      return pieces.some((a, i) =>
        pieces.slice(i + 1).some((b) => Math.hypot(a.x - b.x, a.y - b.y) <= a.radius + b.radius),
      );
    });
    expect(bad).toEqual([]);
  });

  it('紙吹雪の並びは、絵柄の枠を足す前と同じ（photo-frame-season.md の R1）', () => {
    const pieces = framePieces(874, 1782, 780, 'confetti');
    expect(pieces).toHaveLength(146);
    const at = (i: number) => {
      const { x, y, angle, small, color } = pieces[i] as (typeof pieces)[number];
      const [cx, cy, turn] = [x, y, angle].map((v) => Math.round(v * 100) / 100);
      return { x: cx, y: cy, angle: turn, small, color };
    };
    expect([at(0), at(1), at(145)]).toEqual(CONFETTI_BEFORE);
  });

  it.each(SCATTERED)('%s は、同じ大きさならいつも同じ並び', (frame) => {
    expect(framePieces(874, 1782, 780, frame)).toEqual(framePieces(874, 1782, 780, frame));
  });

  it('絵柄の無い枠には散らさない', () => {
    for (const frame of PHOTO_FRAMES.filter((f) => !SCATTERED.includes(f))) {
      expect(framePieces(874, 1782, 780, frame)).toEqual([]);
    }
  });

  it.each([
    [780, 0],
    [0, 1688],
  ])('描画の大きさが %i×%i（埋め込みの欄を閉じたなど）なら 1 つも散らさない', (width, height) => {
    // 間隔も 0 になるので、散らそうとすると終わらない
    expect(framePieces(width, height, 0, 'confetti')).toEqual([]);
  });

  it.each(SCATTERED)(
    '%s は、四辺のどこでも、大きい絵柄にも小さい絵柄にも 2 色以上を使う',
    (frame) => {
      const paper = { width: 874, height: 1782 };
      const colors = new Map<string, Set<string>>();
      for (const { x, y, color, small } of framePieces(paper.width, paper.height, 780, frame)) {
        const side = Math.min(x, paper.width - x) < Math.min(y, paper.height - y) ? 'x' : 'y';
        const far = side === 'x' ? x > paper.width / 2 : y > paper.height / 2;
        const key = `${side}${far}${small}`;
        colors.set(key, (colors.get(key) ?? new Set()).add(color));
      }
      expect(colors.size).toBe(8);
      for (const used of colors.values()) expect(used.size).toBeGreaterThanOrEqual(2);
    },
  );

  it('紙吹雪は 5 色で、紙片の大きさはそろえる', () => {
    const pieces = framePieces(874, 1782, 780, 'confetti');
    expect(new Set(pieces.map((p) => p.color)).size).toBe(5);
    expect(new Set(pieces.map((p) => p.radius)).size).toBe(1);
  });

  it('ハート・星・かぼちゃとコウモリ・風船は、上下が分かる傾きに収める', () => {
    for (const frame of ['hearts', 'stars', 'halloween', 'balloons']) {
      for (const { angle } of framePieces(874, 1782, 780, frame)) {
        expect(Math.abs(angle)).toBeLessThanOrEqual(0.45);
      }
    }
  });
});

describe('drawFrame', () => {
  const draw = (frame: string, photo = { width: 780, height: 1688 }, caption = 112) => {
    const calls: [string, ...unknown[]][] = [];
    const g = new Proxy({} as Record<string, unknown>, {
      get: (target, key: string) =>
        key in target
          ? target[key]
          : (...args: unknown[]) =>
              calls.push([key, ...args, target.strokeStyle, target.fillStyle]),
    });
    const short = Math.min(photo.width, photo.height);
    const paper = frameLayout(photo.width, photo.height, frame, short && caption);
    drawFrame(g, paper, short, frame, frameColors(frame, lp));
    const lines = calls.filter(([name]) => name === 'strokeRect');
    return { calls, lines, paper, lineWidth: g.lineWidth as number };
  };

  it.each([...PHOTO_FRAMES])('%s は、紙の全体を地の色で塗ってから飾る', (frame) => {
    const { calls, paper } = draw(frame);
    expect(calls[0]).toEqual([
      'fillRect',
      0,
      0,
      paper.width,
      paper.height,
      undefined,
      frameColors(frame, lp).ground,
    ]);
  });

  it('線は「なし」に無く、color は文字の色で 1 本、gold は金で 2 本', () => {
    expect(draw('none').calls).toHaveLength(1);
    expect(draw('color').lines.map((l) => l[5])).toEqual([lp.buttonTextColor]);
    expect(draw('gold').lines.map((l) => l[5])).toEqual(['#b08d3a', '#b08d3a']);
  });

  it.each(['color', 'gold'])('%s の線は、写真にも文字にも重ならない', (frame) => {
    const { lines, paper, lineWidth } = draw(frame);
    const inner = (lines.at(-1)?.[1] as number) + lineWidth / 2;
    expect(inner).toBeLessThan(paper.x);
    expect(inner).toBeLessThan(paper.height - (captionTop(paper, 780) + 780 * 0.055));
  });

  it('白い画面の上で端が分かりにくい枠にだけ、いちばん外側に薄い灰色の細い線を引く', () => {
    const edged = PHOTO_FRAMES.filter((f) => draw(f).lines.some((l) => l[5] === '#d9d9d9'));
    expect(edged).toEqual([
      'white',
      'instant',
      'confetti',
      'sakura',
      'snow',
      'hearts',
      'maple',
      'balloons',
    ]);
  });

  it.each(SCATTERED)('%s は、絵柄の数だけ、その場所と色で描く', (frame) => {
    const { calls, paper } = draw(frame);
    const pieces = framePieces(paper.width, paper.height, 780, frame);
    // 花びら・小さい絵柄は、絵柄の中でもう 1 度動かすことがあるので、場所は save の直後だけを見る
    const places = calls.flatMap(([name], i) => (name === 'save' ? [calls[i + 1]] : []));
    expect(places.map((c) => c?.slice(0, 3))).toEqual(
      pieces.map(({ x, y }) => ['translate', x, y]),
    );
    const painted = new Set(
      calls
        .slice(1)
        .filter(([name]) => ['fill', 'fillRect', 'stroke'].includes(name))
        .map((c) => c.at(-1)),
    );
    for (const { color } of pieces) expect(painted).toContain(color);
  });

  it('絵柄の無い枠は、地と線だけを描く', () => {
    for (const frame of PHOTO_FRAMES.filter((f) => ![...SCATTERED, 'seigaiha'].includes(f))) {
      expect(new Set(draw(frame).calls.map(([name]) => name))).not.toContain('save');
    }
  });

  it('ハロウィンのふちは、四辺のどこにも、かぼちゃ（顔がある）とコウモリの両方を描く（photo-frame-occasions.md の R1）', () => {
    const { calls, paper } = draw('halloween');
    const face = frameColors('halloween', lp).ground;
    const kinds = new Map<string, Set<string>>();
    calls.forEach(([name], i) => {
      if (name !== 'save') return;
      const [, x, y] = calls[i + 1] as [string, number, number];
      const end = calls.findIndex(([n], j) => j > i && n === 'restore');
      const pumpkin = calls.slice(i, end).some((c) => c[0] === 'fill' && c.at(-1) === face);
      const horizontal = Math.min(y, paper.height - y) < Math.min(x, paper.width - x);
      const side = horizontal ? (y < 100 ? '上' : '下') : x < 100 ? '左' : '右';
      kinds.set(side, (kinds.get(side) ?? new Set()).add(pumpkin ? 'かぼちゃ' : 'コウモリ'));
    });
    expect([...kinds.keys()].sort()).toEqual(['上', '下', '右', '左'].sort());
    for (const kind of kinds.values()) expect(kind.size).toBe(2);
  });

  it.each([
    [780, 1688],
    [1688, 780],
    [780, 780],
  ])(
    '青海波は、%i×%i の写真で、文字と写真にかからない帯の中だけに敷く（photo-frame-occasions.md の R2）',
    (width, height) => {
      const short = Math.min(width, height);
      const { calls, lines, paper } = draw('seigaiha', { width, height });
      const [outer, inner] = calls.filter(([name]) => name === 'rect').map((c) => c.slice(1, 5));
      expect(outer).toEqual([0, 0, paper.width, paper.height]);
      const [band, top, w, h] = inner as [number, number, number, number];
      expect([top, w, h]).toEqual([band, paper.width - band * 2, paper.height - band * 2]);
      expect(band).toBeLessThan(paper.x);
      // 帯の中だけに描くように、切り抜いてから波を描く
      const names = calls.map(([name]) => name);
      expect(calls.find(([name]) => name === 'clip')?.[1]).toBe('evenodd');
      expect(names.indexOf('clip')).toBeLessThan(names.indexOf('arc'));
      expect(names.lastIndexOf('arc')).toBeLessThan(names.indexOf('restore'));
      // 内側の線も、文字（下のふちの中央・短い辺の 5.5%）にかからない
      const line = lines.at(-1) as [string, number, number, number, number];
      expect(line[1]).toBeLessThan(paper.height - (captionTop(paper, short) + short * 0.055));
      // 帯のどの角にも波がある
      const arcs = calls.filter(([name]) => name === 'arc') as [string, number, number, number][];
      for (const [x, y] of [
        [0, 0],
        [paper.width, 0],
        [0, paper.height],
        [paper.width, paper.height],
      ] as const) {
        expect(arcs.some((a) => Math.hypot(a[1] - x, a[2] - y) < short * 0.03)).toBe(true);
      }
    },
  );

  it('青海波は、紺の線と白い地で描き、文字と日付の 2 行にも内側の線がかからない（photo-frame-occasions.md の R1・R2）', () => {
    const { calls, lines, paper } = draw('seigaiha', undefined, 154);
    const colors = (name: string, at: number) =>
      new Set(calls.filter((c) => c[0] === name).map((c) => c.at(at)));
    expect(colors('stroke', -2)).toEqual(new Set(['#1f4e79']));
    expect(colors('fill', -1)).toEqual(new Set(['#ffffff']));
    expect(lines.map((l) => l[5])).toEqual(['#1f4e79', '#1f4e79']);
    // 日付の下端は、下のふちの中央から文字 1 つぶん下（photo-date.md）
    expect(lines.at(-1)?.[1]).toBeLessThan(paper.height - (paper.captionY + 780 * 0.055));
  });

  it.each(['maple', 'halloween', 'seigaiha', 'balloons'])(
    '%s は、描画の大きさが 0（埋め込みの欄を閉じたなど）でも終わり、絵柄を描かない',
    (frame) => {
      for (const size of [
        { width: 0, height: 1688 },
        { width: 780, height: 0 },
      ]) {
        const names = draw(frame, size).calls.map(([name]) => name);
        expect(names).not.toContain('fill');
        expect(names).not.toContain('arc');
      }
    },
  );

  it.each(['maple', 'halloween', 'balloons'])(
    '%s の絵柄は、並べるときに空けた半径の中に描く（photo-frame-occasions.md の R2）',
    (frame) => {
      const { calls, paper } = draw(frame);
      const sizes = framePieces(paper.width, paper.height, 780, frame).map((p) => p.radius);
      const starts = calls.flatMap(([name], i) => (name === 'save' ? [i] : []));
      const over = starts.filter((start, piece) => {
        const end = calls.findIndex(([name], i) => i > start && name === 'restore');
        const reach = calls.slice(start, end).map(([name, ...args]) => {
          const [x = 0, y = 0, a = 0, b = 0] = args as number[];
          if (name === 'moveTo' || name === 'lineTo') return Math.hypot(x, y);
          // 曲線は制御点の内側に収まるので、終点だけでなく制御点も見れば足りる
          if (name === 'quadraticCurveTo') return Math.max(Math.hypot(x, y), Math.hypot(a, b));
          if (name === 'fillRect') return Math.hypot(x, y);
          if (name !== 'ellipse') return 0;
          return Math.max(
            ...Array.from({ length: 72 }, (_, i) =>
              Math.hypot(
                x + a * Math.cos((i * Math.PI) / 36),
                y + b * Math.sin((i * Math.PI) / 36),
              ),
            ),
          );
        });
        return Math.max(...reach) > (sizes[piece] as number) + 1e-9;
      });
      expect(starts).toHaveLength(sizes.length);
      expect(over).toEqual([]);
    },
  );

  it('紅葉は、赤・だいだい・黄の葉にする（photo-frame-occasions.md の R1）', () => {
    const hues = new Set(
      framePieces(874, 1782, 780, 'maple').map(({ color }) => {
        const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16)) as [
          number,
          number,
          number,
        ];
        const hue = (60 * (g - b)) / (r - b);
        return hue < 12 ? '赤' : hue < 32 ? 'だいだい' : hue >= 40 && hue < 60 ? '黄' : 'ほか';
      }),
    );
    expect(hues).toEqual(new Set(['赤', 'だいだい', '黄']));
  });
});
