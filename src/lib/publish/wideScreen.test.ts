import { afterEach, describe, expect, it, vi } from 'vitest';
import { fontSize, square, stubCanvas } from '../../../test/canvas';
import { createWideScreen } from './wideScreen';

afterEach(() => {
  vi.restoreAllMocks();
});

const URL = 'https://a.jp/ar/';
const LONG_URL = `https://example.com/${'a'.repeat(280)}`;
const SCAN = 'QR コードを読み取ると始まります';
const POINT = 'QR コードで開き、左の絵にかざしてください';
const post = {
  heading: '秋祭り',
  message: '会場は中央公園',
  url: URL,
  color: '#e52e2e',
  textColor: '#fffbe6',
};
const image = (width: number, height: number) =>
  Object.assign(new Image(), { width, height }) as HTMLImageElement;
const scene = { kind: 'scene', image: image(6144, 3072) } as const;
const target = { kind: 'target', image: image(900, 1200) } as const;

/** テレビに端を切られても残る所 */
const SAFE = { left: 48, top: 48, right: 1920 - 48, bottom: 1080 - 48 };
/** 右の白い所の左の端 */
const SIDE = 1200;

const joined = (texts: { text: string }[]) => texts.map((t) => t.text).join('');

/** QR コードのマスが占める範囲と、マスの大きさ */
function qrArea(rects: { fill: string; box: number[] }[]) {
  const cells = rects
    .filter((r) => r.fill === '#000000')
    .map((r) => r.box as [number, number, number, number]);
  return {
    sizes: new Set(cells.flatMap(([, , w, h]) => [w, h])),
    left: Math.min(...cells.map(([x]) => x)),
    right: Math.max(...cells.map(([x, , w]) => x + w)),
    top: Math.min(...cells.map(([, y]) => y)),
    bottom: Math.max(...cells.map(([, y, , h]) => y + h)),
  };
}

describe('createWideScreen', () => {
  it('360 度は、1920 × 1080 の左に景色の正面をゆがめずに敷いて見出しを書き、右の白い所に QR コードと案内を描く', () => {
    const { toDataURL, images, rects, texts } = stubCanvas();
    expect(createWideScreen(post, scene)).toBe('data:image/png;base64,AA');
    const canvas = toDataURL.mock.contexts[0] as HTMLCanvasElement;
    expect([canvas.width, canvas.height]).toEqual([1920, 1080]);
    expect(images()).toHaveLength(1);
    const [drawn] = images();
    expect(drawn?.image).toBe(scene.image);
    expect(drawn?.to).toEqual([0, 0, 1200, 740]);
    const [sx = 0, sy = 0, sw = 0, sh = 0] = drawn?.from ?? [];
    expect([sx + sw / 2, sy + sh / 2]).toEqual([3072, 1536]);
    expect(sw / sh).toBeCloseTo(1200 / 740);
    expect(rects().slice(0, 2)).toEqual([
      { kind: 'rect', fill: '#ffffff', box: [0, 0, 1920, 1080] },
      { kind: 'rect', fill: '#e52e2e', box: [0, 0, 1200, 1080] },
    ]);
    expect(texts().map((t) => [t.text, t.fill, t.x])).toEqual([
      ['秋祭り', '#fffbe6', 600],
      ['会場は中央公園', '#000000', 1560],
      [SCAN, '#000000', 1560],
      [URL, '#000000', 1560],
    ]);
  });

  it.each([
    ['縦長', 900, 1200],
    ['横長', 1600, 900],
  ])(
    '画像トラッキングは、かざす画像（%s）の全体を白いふち付きで、見出しの上に入れ、かざすように案内する',
    (_, width, height) => {
      const { images, rects, texts } = stubCanvas();
      createWideScreen(post, { kind: 'target', image: image(width, height) });
      const [drawn] = images();
      expect(drawn?.from).toEqual([0, 0, width, height]);
      const [x = 0, y = 0, w = 0, h = 0] = drawn?.to ?? [];
      expect(w / h).toBeCloseTo(width / height);
      expect(x + w / 2).toBeCloseTo(600);
      expect(x - 12).toBeGreaterThanOrEqual(SAFE.left);
      expect(y - 12).toBeGreaterThanOrEqual(SAFE.top);
      expect(x + w + 12).toBeLessThanOrEqual(SIDE - 48);
      expect(y + h + 12).toBeLessThanOrEqual(740);
      expect(rects()[2]).toEqual({
        kind: 'rect',
        fill: '#ffffff',
        box: [x - 12, y - 12, w + 24, h + 24],
      });
      expect(joined(texts())).toBe(`秋祭り会場は中央公園${POINT}${URL}`);
    },
  );

  it('絵を入れないと、左の色の地に、絵を入れたときより大きな見出しを書く', () => {
    const { images, texts } = stubCanvas();
    createWideScreen(post, null);
    expect(images()).toEqual([]);
    expect(joined(texts())).toBe(`秋祭り会場は中央公園${SCAN}${URL}`);
    const [plain] = texts();
    expect([plain?.x, plain?.y]).toEqual([600, 540]);
    createWideScreen(post, scene);
    const pictured = texts()[4];
    expect(pictured?.text).toBe('秋祭り');
    expect(fontSize(plain?.font ?? '')).toBeGreaterThan(fontSize(pictured?.font ?? ''));
  });

  it('案内の文が空なら描かず、残りを上下の真ん中に寄せる', () => {
    const { rects, texts } = stubCanvas();
    createWideScreen({ ...post, message: '' }, scene);
    expect(joined(texts())).toBe(`秋祭り${SCAN}${URL}`);
    const { top } = qrArea(rects());
    const url = texts()[2];
    const bottom = (url?.y ?? 0) + fontSize(url?.font ?? '') / 2;
    expect(Math.abs((top + bottom) / 2 - 540)).toBeLessThan(50);
  });

  it.each([
    ['短い URL', URL, 18],
    ['300 文字の URL', LONG_URL, 8],
  ])(
    'QR コードは、右の白い所の真ん中に、同じ整数のマスで、まわりを 4 マス空けて大きく描く（%s）',
    (_, url, atLeast) => {
      const { rects } = stubCanvas();
      createWideScreen({ ...post, url }, scene);
      const { sizes, left, right, top, bottom } = qrArea(rects());
      expect(sizes.size).toBe(1);
      const [cell = 0] = sizes;
      expect(Number.isInteger(cell)).toBe(true);
      expect(cell).toBeGreaterThanOrEqual(atLeast);
      expect(right - left + cell * 8).toBeLessThanOrEqual(620);
      expect(bottom - top + cell * 8).toBeLessThanOrEqual(620);
      expect(Math.abs((left + right) / 2 - 1560)).toBeLessThan(1);
    },
  );

  it('背景の正面の向きを変えていれば、その向きを、継ぎ目なく左いっぱいに敷く', () => {
    const { images } = stubCanvas();
    createWideScreen(post, { ...scene, turn: 180 });
    const drawn = images();
    expect(drawn).toHaveLength(2);
    for (const { to } of drawn) expect(to).toEqual([0, 0, 1200, 740]);
    const [left, right] = drawn.map(({ from }) => from[0] ?? 0).sort((a, b) => a - b);
    expect((right ?? 0) - (left ?? 0)).toBeCloseTo(6144);
    expect((left ?? 0) + (drawn[0]?.from[2] ?? 0) / 2).toBeCloseTo(0);
  });

  it('長い ID の入った URL は、1 行に収めるために小さくせず、途中で折って読める大きさで書く', () => {
    const { g, texts } = stubCanvas();
    g.measureText = (text: string) => ({ width: square(text, fontSize(g.font)) * 0.65 });
    const url = `https://example.com/ar/${'k'.repeat(70)}/`;
    createWideScreen({ ...post, url }, scene);
    const lines = texts().slice(3);
    expect(joined(lines)).toBe(url);
    for (const { font } of lines) expect(fontSize(font)).toBeGreaterThanOrEqual(20);
  });

  // 日本語のパスは %E3%81… に変わり、数字・大文字・% は小文字より幅が広い
  it.each([
    ['360 度', scene, 740, 0.6, '⭐⭐⭐⭐'],
    ['画像トラッキング', target, 740, 0.6, '⭐⭐⭐⭐'],
    ['絵なし', null, SAFE.top, 0.6, '⭐⭐⭐⭐'],
    ['幅の広い文字の URL', target, 740, 0.95, '⭐⭐⭐⭐'],
    ['案内の文なし・幅の広い文字の URL', target, 740, 0.95, null],
  ] as const)(
    'いちばん長い文（見出し 40 文字・案内 60 文字の絵文字入り・URL 300 文字）でも、全部の文字が端から離れた場所に収まり、重ならない（%s）',
    (_, picture, headingTop, narrow, stars) => {
      const { g, rects, texts } = stubCanvas();
      // 絵文字は全角の文字より幅が広い。半角の幅は文字による
      const wide = (text: string) => (/^[\x20-\x7e]*$/.test(text) ? narrow : 1.25);
      g.measureText = (text: string) => ({ width: square(text, fontSize(g.font)) * wide(text) });
      const heading = `⭐⭐⭐⭐${'宝'.repeat(36)}`;
      const message = stars === null ? '' : `${stars}${'案'.repeat(56)}`;
      createWideScreen({ ...post, heading, message, url: LONG_URL }, picture);
      const caption = picture?.kind === 'target' ? POINT : SCAN;
      expect(joined(texts()).replaceAll(' ', '')).toBe(
        `${heading}${message}${caption}${LONG_URL}`.replaceAll(' ', ''),
      );
      const lines = texts().map((t) => {
        const size = fontSize(t.font);
        const half = (square(t.text, size) * wide(t.text)) / 2;
        return {
          side: t.fill === '#000000',
          left: t.x - half,
          right: t.x + half,
          top: t.y - size / 2,
          bottom: t.y + size / 2,
        };
      });
      for (const l of lines) {
        expect(l.left).toBeGreaterThanOrEqual(l.side ? SIDE : SAFE.left);
        expect(l.right).toBeLessThanOrEqual(l.side ? SAFE.right : SIDE);
        expect(l.top).toBeGreaterThanOrEqual(l.side ? SAFE.top : headingTop);
        expect(l.bottom).toBeLessThanOrEqual(SAFE.bottom);
      }
      const { sizes, top, bottom } = qrArea(rects());
      const [cell = 0] = sizes;
      const inOrder = (group: { top: number; bottom: number }[]) =>
        group.slice(1).forEach((l, i) => {
          expect(l.top).toBeGreaterThanOrEqual(group[i]?.bottom ?? 0);
        });
      inOrder(lines.filter((l) => !l.side));
      const qr = { top: top - cell * 4, bottom: bottom + cell * 4 };
      const side = lines.filter((l) => l.side);
      inOrder([...side.filter((l) => l.top < qr.top), qr, ...side.filter((l) => l.top >= qr.top)]);
    },
  );
});
