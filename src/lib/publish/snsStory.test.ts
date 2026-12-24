import { afterEach, describe, expect, it, vi } from 'vitest';
import { fontSize, square, stubCanvas } from '../../../test/canvas';
import { createSnsStory } from './snsStory';

afterEach(() => {
  vi.restoreAllMocks();
});

const URL = 'https://a.jp/ar/';
const LONG_URL = `https://example.com/${'a'.repeat(280)}`;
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

/** ストーリーズのアプリの表示が重ならない高さ */
const SAFE = { top: 250, bottom: 1920 - 340 };
/** 白い札の場所 */
const CARD = { left: 50, top: 1140, right: 1030, bottom: 1570 };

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

describe('createSnsStory', () => {
  it('360 度は、1080 × 1920 の色の地の上に景色の正面をゆがめずに敷き、見出しと、白い札に QR コードと案内を描く', () => {
    const { toDataURL, images, rects, texts } = stubCanvas();
    expect(createSnsStory(post, scene)).toBe('data:image/png;base64,AA');
    const canvas = toDataURL.mock.contexts[0] as HTMLCanvasElement;
    expect([canvas.width, canvas.height]).toEqual([1080, 1920]);
    expect(images()).toHaveLength(1);
    const [drawn] = images();
    expect(drawn?.image).toBe(scene.image);
    expect(drawn?.to).toEqual([0, 0, 1080, 860]);
    const [sx = 0, sy = 0, sw = 0, sh = 0] = drawn?.from ?? [];
    expect([sx + sw / 2, sy + sh / 2]).toEqual([3072, 1536]);
    expect(sw / sh).toBeCloseTo(1080 / 860);
    expect(rects().slice(1, 3)).toEqual([
      { kind: 'rect', fill: '#e52e2e', box: [0, 0, 1080, 1920] },
      { kind: 'rect', fill: '#ffffff', box: [50, 1140, 980, 430] },
    ]);
    expect(texts().map((t) => [t.text, t.fill, t.x])).toEqual([
      ['秋祭り', '#fffbe6', 540],
      ['会場は中央公園', '#000000', 740],
      [SCAN, '#000000', 740],
      [URL, '#000000', 740],
    ]);
  });

  it.each([
    ['縦長', 900, 1200],
    ['横長', 1600, 900],
  ])(
    '画像トラッキングは、かざす画像（%s）の全体を白いふち付きで、アプリの表示と重ならない所に入れ、かざすように案内する',
    (_, width, height) => {
      const { images, rects, texts } = stubCanvas();
      createSnsStory(post, { kind: 'target', image: image(width, height) });
      const [drawn] = images();
      expect(drawn?.from).toEqual([0, 0, width, height]);
      const [x = 0, y = 0, w = 0, h = 0] = drawn?.to ?? [];
      expect(w / h).toBeCloseTo(width / height);
      expect(x + w / 2).toBeCloseTo(540);
      expect(x).toBeGreaterThanOrEqual(12);
      expect(y - 12).toBeGreaterThanOrEqual(SAFE.top);
      expect(y + h + 12).toBeLessThanOrEqual(860);
      expect(rects()[2]).toEqual({
        kind: 'rect',
        fill: '#ffffff',
        box: [x - 12, y - 12, w + 24, h + 24],
      });
      expect(joined(texts())).toBe(`秋祭り会場は中央公園${POINT}${URL}`);
    },
  );

  it('絵を入れないと、色の地に、絵を入れたときより大きな見出しを書く', () => {
    const { images, texts } = stubCanvas();
    createSnsStory(post, null);
    expect(images()).toEqual([]);
    expect(joined(texts())).toBe(`秋祭り会場は中央公園${SCAN}${URL}`);
    const [plain] = texts();
    createSnsStory(post, scene);
    const pictured = texts()[4];
    expect(pictured?.text).toBe('秋祭り');
    expect(fontSize(plain?.font ?? '')).toBeGreaterThan(fontSize(pictured?.font ?? ''));
  });

  it.each([
    ['アプリ不要・スマホのブラウザで AR を体験できます'],
    ['スマホをかざすと、花火が上がります'],
    ['お店のポスターで宝探しができます'],
    ['駅前の商店街で宝探しを開催中です'],
  ])('案内の文は、最後の行に「ます」などの短い切れ端が残らないように折り返す（%s）', (message) => {
    const { texts } = stubCanvas();
    createSnsStory({ ...post, message }, scene);
    const scan = texts().findIndex((t) => t.text === SCAN);
    const lines = texts()
      .slice(1, scan)
      .map((t) => t.text);
    expect(lines.join('').replaceAll(' ', '')).toBe(message.replaceAll(' ', ''));
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.at(-1)?.length).toBeGreaterThanOrEqual(4);
  });

  it('切れ端の無い案内の文は、語の途中で折れる所まで幅を狭めない', () => {
    const { texts } = stubCanvas();
    const message = 'クリスマス限定、スマホをかざすと、動物たちが動きだします';
    createSnsStory({ ...post, message }, scene);
    const scan = texts().findIndex((t) => t.text === SCAN);
    expect(texts()[1]?.text).toMatch(/、$|スマホを$/);
    expect(scan).toBeGreaterThan(2);
  });

  it('案内の文が空なら描かず、残りの文を QR コードの高さの真ん中に寄せる', () => {
    const { rects, texts } = stubCanvas();
    createSnsStory({ ...post, message: '' }, scene);
    const [, scan, url] = texts();
    expect(joined(texts())).toBe(`秋祭り${SCAN}${URL}`);
    const { top, bottom } = qrArea(rects());
    expect(((scan?.y ?? 0) + (url?.y ?? 0)) / 2).toBeCloseTo((top + bottom) / 2, 0);
  });

  it.each([
    ['短い URL', URL],
    ['300 文字の URL', LONG_URL],
  ])('QR コードは、白い札の左に、同じ整数のマスで、まわりを 4 マス空けて描く（%s）', (_, url) => {
    const { rects } = stubCanvas();
    createSnsStory({ ...post, url }, scene);
    const { sizes, left, right, top, bottom } = qrArea(rects());
    expect(sizes.size).toBe(1);
    const [cell = 0] = sizes;
    expect(Number.isInteger(cell)).toBe(true);
    expect(cell).toBeGreaterThanOrEqual(4);
    expect(left - cell * 4).toBeGreaterThanOrEqual(CARD.left);
    expect(right + cell * 4).toBeLessThanOrEqual(460);
    expect(top - cell * 4).toBeGreaterThanOrEqual(CARD.top);
    expect(bottom + cell * 4).toBeLessThanOrEqual(CARD.bottom);
  });

  it.each([
    ['360 度', scene, 860],
    ['画像トラッキング', target, 860],
    ['絵なし', null, SAFE.top],
  ] as const)(
    'いちばん長い文（見出し 40 文字・案内 60 文字の絵文字入り・URL 300 文字）でも、全部の文字が場所に収まり、重ならない（%s）',
    (_, picture, headingTop) => {
      const { g, texts } = stubCanvas();
      // 絵文字は全角の文字より幅が広く、半角は文字の大きさの 6 割ほどの幅
      const wide = (text: string) => (/^[\x20-\x7e]*$/.test(text) ? 0.6 : 1.25);
      g.measureText = (text: string) => ({ width: square(text, fontSize(g.font)) * wide(text) });
      const heading = `⭐⭐⭐⭐${'宝'.repeat(36)}`;
      const message = `⭐⭐⭐⭐${'案'.repeat(56)}`;
      createSnsStory({ ...post, heading, message, url: LONG_URL }, picture);
      const caption = picture?.kind === 'target' ? POINT : SCAN;
      expect(joined(texts()).replaceAll(' ', '')).toBe(
        `${heading}${message}${caption}${LONG_URL}`.replaceAll(' ', ''),
      );
      const lines = texts().map((t) => {
        const size = fontSize(t.font);
        const half = (square(t.text, size) * wide(t.text)) / 2;
        return {
          fill: t.fill,
          left: t.x - half,
          right: t.x + half,
          top: t.y - size / 2,
          bottom: t.y + size / 2,
        };
      });
      for (const l of lines) {
        const inCard = l.fill === '#000000';
        expect(l.left).toBeGreaterThanOrEqual(inCard ? 460 : 0);
        expect(l.right).toBeLessThanOrEqual(inCard ? CARD.right : 1080);
        expect(l.top).toBeGreaterThanOrEqual(inCard ? CARD.top : headingTop);
        expect(l.bottom).toBeLessThanOrEqual(inCard ? CARD.bottom : CARD.top);
        expect(l.bottom).toBeLessThanOrEqual(SAFE.bottom);
      }
      lines.slice(1).forEach((l, i) => {
        expect(l.top).toBeGreaterThanOrEqual(lines[i]?.bottom ?? 0);
      });
    },
  );
});
