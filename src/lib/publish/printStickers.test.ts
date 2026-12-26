import QRCode from 'qrcode';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fontSize, square, stubCanvas } from '../../../test/canvas';
import { createStickers, type Sticker } from './printStickers';

const sticker: Sticker = {
  heading: '宝探し',
  url: 'https://example.com/ar/',
  color: '#e52e2e',
  textColor: '#fffbe6',
};
const CAPTION = 'スマホのカメラで読み取ってください';

/** 約 6 cm 角・300 dpi。紙の真ん中に横 3 枚・縦 4 枚 */
const SIDE = 708;
const ORIGIN = { x: 178, y: 338 };
/** 4 mm（47.24 px）を下回らない px */
const SAFE = 48;
const PLACES = [0, 1, 2, 3].flatMap((row) =>
  [0, 1, 2].map((column) => ({ x: ORIGIN.x + column * SIDE, y: ORIGIN.y + row * SIDE })),
);
const LONG_URL = `https://example.com/${'a'.repeat(280)}`;

afterEach(() => {
  vi.restoreAllMocks();
});

/** 左上のシールに描いた物か */
const isFirst = ({ x, y }: { x: number; y: number }) => x < ORIGIN.x + SIDE && y < ORIGIN.y + SIDE;

/** 描いた四角のうち、左上のシールの、その色の分 */
function firstRects(rects: { fill: string; box: number[] }[], fill: string) {
  return rects
    .filter((r) => r.fill === fill && isFirst({ x: r.box[0] ?? 0, y: r.box[1] ?? 0 }))
    .map((r) => r.box);
}

describe('createStickers', () => {
  it('A4・300 dpi の紙に、同じシールを横 3 枚・縦 4 枚、すき間なく真ん中に並べる', () => {
    const { toDataURL, texts, rects } = stubCanvas();
    expect(createStickers(sticker)).toBe('data:image/png;base64,AA');
    const canvas = toDataURL.mock.contexts[0] as HTMLCanvasElement;
    expect([canvas.width, canvas.height]).toEqual([2480, 3508]);
    const bands = rects().filter((r) => r.fill === '#e52e2e');
    expect(bands.map(({ box: [x = 0, y = 0] }) => ({ x: x - SAFE, y: y - SAFE }))).toEqual(PLACES);
    const cells = rects().filter((r) => r.fill === '#000000');
    const count = cells.length / PLACES.length;
    const first = cells.slice(0, count).map((c) => c.box);
    PLACES.forEach(({ x: left, y: top }, i) => {
      const own = cells.slice(i * count, (i + 1) * count);
      const [dx, dy] = [left - ORIGIN.x, top - ORIGIN.y];
      expect(own.map(({ box: [x = 0, y = 0, w, h] }) => [x - dx, y - dy, w, h])).toEqual(first);
    });
    for (const text of ['宝探し', CAPTION]) {
      const drawn = texts().filter((t) => t.text === text);
      const [start] = drawn.filter(isFirst);
      expect(drawn.map(({ x, y }) => ({ x, y }))).toEqual(
        PLACES.map(({ x, y }) => ({
          x: (start?.x ?? 0) + x - ORIGIN.x,
          y: (start?.y ?? 0) + y - ORIGIN.y,
        })),
      );
    }
  });

  it('見出しは色の帯の真ん中に開始ボタンの文字の色で、読み取り方は黒で書く', () => {
    const { texts, rects } = stubCanvas();
    createStickers(sticker);
    const [x = 0, y = 0, width = 0, height = 0] = firstRects(rects(), '#e52e2e')[0] ?? [];
    const own = texts().filter(isFirst);
    expect(own.map(({ text, fill }) => [text, fill])).toEqual([
      ['宝探し', '#fffbe6'],
      [CAPTION, '#000000'],
    ]);
    expect(own[0]).toMatchObject({ x: x + width / 2, y: y + height / 2 });
    expect(own.every((t) => t.font.startsWith('700 '))).toBe(true);
  });

  it('切る目印の「＋」を、シールのすべての角に付ける', () => {
    const { rects } = stubCanvas();
    createStickers(sticker);
    const marks = rects().filter((r) => r.fill === '#999999');
    // 角は 4 列 × 5 行。1 つの角に横と縦の 2 本
    expect(marks).toHaveLength(40);
    const centers = new Set(
      marks.map(({ box: [x = 0, y = 0, w = 0, h = 0] }) => `${x + w / 2},${y + h / 2}`),
    );
    const corners = PLACES.flatMap(({ x, y }) =>
      [0, SIDE].flatMap((dx) => [0, SIDE].map((dy) => `${x + dx},${y + dy}`)),
    );
    expect([...centers].sort()).toEqual([...new Set(corners)].sort());
    for (const { box } of marks) expect(Math.max(box[2] ?? 0, box[3] ?? 0) / 2).toBeLessThan(SAFE);
  });

  it.each(['https://example.com/ar/', LONG_URL])(
    'QR コードは中身と並びが同じで、まわりに 4 マスの余白がある',
    (url) => {
      const { rects, texts } = stubCanvas();
      createStickers({ ...sticker, url });
      const { size, data } = QRCode.create(url, { errorCorrectionLevel: 'M' }).modules;
      const cells = firstRects(rects(), '#000000');
      const [x0 = 0, y0 = 0, scale = 0] = cells[0] ?? [];
      const drawn = new Uint8Array(size * size);
      const shapes = new Set(cells.map(([, , w, h]) => `${w}x${h}`));
      for (const [x = 0, y = 0] of cells) drawn[((y - y0) / scale) * size + (x - x0) / scale] = 1;
      expect([...shapes]).toEqual([`${scale}x${scale}`]);
      expect([...drawn]).toEqual([...data]);
      // 約 34 mm（400 px）に、余白を含めて収まるいちばん大きなマス
      expect(scale).toBe(Math.floor(400 / (size + 8)));
      const quiet = scale * 4;
      const [, y = 0, , height = 0] = firstRects(rects(), '#e52e2e')[0] ?? [];
      expect(y0 - quiet).toBeGreaterThanOrEqual(y + height);
      const caption = texts().find((t) => t.fill === '#000000');
      const half = fontSize(caption?.font ?? '') / 2;
      expect((caption?.y ?? 0) - half).toBeGreaterThanOrEqual(y0 + scale * size + quiet);
      expect((caption?.y ?? 0) + half).toBeLessThanOrEqual(ORIGIN.y + SIDE - SAFE);
      expect(square(CAPTION, half * 2)).toBeLessThanOrEqual(SIDE - SAFE * 2);
    },
  );

  it.each(['https://example.com/ar/', LONG_URL])(
    'ロゴ入りの QR コードなら、どのシールでも QR コードの真ん中にロゴが入り、文字に重ならない',
    (url) => {
      const { images, rects, texts } = stubCanvas();
      const image = new Image(40, 20);
      createStickers({ ...sticker, url, qrLogo: { file: 'logo.png', image, ground: '#ffffff' } });
      const cells = firstRects(rects(), '#000000');
      const xs = cells.map(([x = 0]) => x);
      const ys = cells.map(([, y = 0]) => y);
      const scale = cells[0]?.[2] ?? 0;
      const [left, right] = [Math.min(...xs), Math.max(...xs) + scale];
      const [top, bottom] = [Math.min(...ys), Math.max(...ys) + scale];
      expect(Number.isInteger(scale)).toBe(true);
      const centers = images().map(({ to: [x = 0, y = 0, w = 0, h = 0] }) => ({
        x: x + w / 2,
        y: y + h / 2,
      }));
      const [dx, dy] = [(left + right) / 2 - ORIGIN.x, (top + bottom) / 2 - ORIGIN.y];
      expect(centers).toEqual(PLACES.map(({ x, y }) => ({ x: x + dx, y: y + dy })));
      const [, y = 0, , height = 0] = firstRects(rects(), '#e52e2e')[0] ?? [];
      expect(top - scale * 4).toBeGreaterThanOrEqual(y + height);
      const caption = texts().find((t) => t.fill === '#000000');
      expect((caption?.y ?? 0) - fontSize(caption?.font ?? '') / 2).toBeGreaterThanOrEqual(
        bottom + scale * 4,
      );
    },
  );

  it('上限の長さの見出しでも、文字は全部残り、帯からはみ出さない', () => {
    const { texts, rects } = stubCanvas();
    createStickers({ ...sticker, heading: '宝'.repeat(40) });
    const [x = 0, y = 0, width = 0, height = 0] = firstRects(rects(), '#e52e2e')[0] ?? [];
    const lines = texts().filter((t) => isFirst(t) && t.fill === '#fffbe6');
    expect(lines.map((t) => t.text).join('')).toBe('宝'.repeat(40));
    for (const t of lines) {
      const size = fontSize(t.font);
      const half = square(t.text, size) / 2;
      expect(t.x - half).toBeGreaterThan(x);
      expect(t.x + half).toBeLessThan(x + width);
      expect(t.y - size / 2).toBeGreaterThan(y);
      expect(t.y + size / 2).toBeLessThan(y + height);
    }
  });

  it('絵を作れないときは失敗を伝える', () => {
    const { toDataURL } = stubCanvas();
    toDataURL.mockReturnValue('data:,');
    expect(() => createStickers(sticker)).toThrow('画像を作れません');
  });
});
