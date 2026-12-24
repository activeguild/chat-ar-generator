import { afterEach, describe, expect, it, vi } from 'vitest';
import { fontSize, square, stubCanvas } from '../../../test/canvas';
import { createSnsPost } from './snsPost';

afterEach(() => {
  vi.restoreAllMocks();
});

const URL = 'https://a.example/ar/';
const SCAN = 'QR コードを読み取ると始まります';
const POINT = 'QR コードで開き、上の絵にかざしてください';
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

/** 折り返した行が 1 文字ずつ数えられないよう、つなげた文で比べる */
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

describe('createSnsPost', () => {
  it('360 度は、1080 × 1350 の上に景色の正面をゆがめずに敷き、色の帯に見出し、下に QR コードと案内を描く', () => {
    const { toDataURL, images, rects, texts } = stubCanvas();
    expect(createSnsPost(post, scene)).toBe('data:image/png;base64,AA');
    const canvas = toDataURL.mock.contexts[0] as HTMLCanvasElement;
    expect([canvas.width, canvas.height]).toEqual([1080, 1350]);
    expect(images()).toHaveLength(1);
    const [drawn] = images();
    expect(drawn?.image).toBe(scene.image);
    expect(drawn?.to).toEqual([0, 0, 1080, 760]);
    const [sx = 0, sy = 0, sw = 0, sh = 0] = drawn?.from ?? [];
    expect([sx + sw / 2, sy + sh / 2]).toEqual([3072, 1536]);
    expect(sw / sh).toBeCloseTo(1080 / 760);
    expect(rects().slice(0, 2)).toEqual([
      { kind: 'rect', fill: '#ffffff', box: [0, 0, 1080, 1350] },
      { kind: 'rect', fill: '#e52e2e', box: [0, 760, 1080, 200] },
    ]);
    expect(texts().map((t) => [t.text, t.fill, t.x])).toEqual([
      ['秋祭り', '#fffbe6', 540],
      ['会場は中央公園', '#000000', 720],
      [SCAN, '#000000', 720],
      [URL, '#000000', 720],
    ]);
    expect(texts()[0]?.y).toBe(860);
  });

  it('画像トラッキングは、色の地にかざす画像の全体を白いふち付きで入れ、かざすように案内する', () => {
    const { images, rects, texts } = stubCanvas();
    createSnsPost(post, target);
    const [drawn] = images();
    expect(drawn?.from).toEqual([0, 0, 900, 1200]);
    const [x = 0, y = 0, w = 0, h = 0] = drawn?.to ?? [];
    expect(w / h).toBeCloseTo(0.75);
    expect(x + w / 2).toBeCloseTo(540);
    expect(y).toBeGreaterThanOrEqual(12);
    expect(y + h).toBeLessThanOrEqual(760);
    expect(rects().slice(1, 3)).toEqual([
      { kind: 'rect', fill: '#e52e2e', box: [0, 0, 1080, 960] },
      { kind: 'rect', fill: '#ffffff', box: [x - 12, y - 12, w + 24, h + 24] },
    ]);
    expect(joined(texts())).toBe(`秋祭り会場は中央公園${POINT}${URL}`);
  });

  it('絵を入れないと、色の地の真ん中に見出しを大きく書く', () => {
    const { images, rects, texts } = stubCanvas();
    createSnsPost(post, null);
    expect(images()).toEqual([]);
    expect(rects()[1]).toEqual({ kind: 'rect', fill: '#e52e2e', box: [0, 0, 1080, 960] });
    expect([texts()[0]?.x, texts()[0]?.y]).toEqual([540, 480]);
    expect(joined(texts())).toBe(`秋祭り会場は中央公園${SCAN}${URL}`);
  });

  it('案内の文が空なら描かず、残りの文を QR コードの高さの真ん中に寄せる', () => {
    const { texts } = stubCanvas();
    createSnsPost({ ...post, message: '' }, scene);
    const [, scan, url] = texts();
    expect(joined(texts())).toBe(`秋祭り${SCAN}${URL}`);
    expect(((scan?.y ?? 0) + (url?.y ?? 0)) / 2).toBe(1155);
  });

  it.each([
    ['短い URL', URL],
    ['300 文字の URL', `https://example.com/${'a'.repeat(280)}`],
  ])('QR コードは、白い所の左に、同じ整数のマスで、まわりを 4 マス空けて描く（%s）', (_, url) => {
    const { rects } = stubCanvas();
    createSnsPost({ ...post, url }, scene);
    const { sizes, left, right, top, bottom } = qrArea(rects());
    expect(sizes.size).toBe(1);
    const [cell = 0] = sizes;
    expect(Number.isInteger(cell)).toBe(true);
    expect(cell).toBeGreaterThanOrEqual(4);
    expect(left - cell * 4).toBeGreaterThanOrEqual(0);
    expect(right + cell * 4).toBeLessThanOrEqual(410);
    expect(top - cell * 4).toBeGreaterThanOrEqual(960);
    expect(bottom + cell * 4).toBeLessThanOrEqual(1350);
  });

  it.each([
    ['scene', scene, 760],
    ['target', target, 760],
    ['絵なし', null, 0],
  ] as const)(
    'いちばん長い文（見出し 40 文字・案内 60 文字。全角より幅の広い絵文字入り）でも、全部の文字が場所に収まり、重ならない（%s）',
    (_, picture, headingTop) => {
      const { g, texts } = stubCanvas();
      const wide = 1.25;
      g.measureText = (text: string) => ({ width: square(text, fontSize(g.font)) * wide });
      const heading = `⭐⭐⭐⭐${'宝'.repeat(36)}`;
      const message = `⭐⭐⭐⭐${'案'.repeat(56)}`;
      createSnsPost({ ...post, heading, message }, picture);
      const all = joined(texts());
      expect(all.startsWith(heading + message)).toBe(true);
      const lines = texts().map((t) => {
        const size = fontSize(t.font);
        const half = (square(t.text, size) * wide) / 2;
        return {
          fill: t.fill,
          left: t.x - half,
          right: t.x + half,
          top: t.y - size / 2,
          bottom: t.y + size / 2,
        };
      });
      const headings = lines.filter((l) => l.fill === '#fffbe6');
      const infos = lines.filter((l) => l.fill !== '#fffbe6');
      for (const l of headings) {
        expect(l.left).toBeGreaterThan(0);
        expect(l.right).toBeLessThan(1080);
        expect(l.top).toBeGreaterThan(headingTop);
        expect(l.bottom).toBeLessThan(960);
      }
      for (const l of infos) {
        expect(l.left).toBeGreaterThan(390);
        expect(l.right).toBeLessThan(1080);
        expect(l.top).toBeGreaterThan(960);
        expect(l.bottom).toBeLessThan(1350);
      }
      lines.slice(1).forEach((l, i) => {
        expect(l.top).toBeGreaterThanOrEqual(lines[i]?.bottom ?? 0);
      });
    },
  );
});
