import QRCode from 'qrcode';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fontSize, square, stubCanvas } from '../../../test/canvas';
import { createCards } from './printCards';
import type { Poster } from './printPoster';

const card: Poster = {
  heading: '宝探し',
  message: 'アプリ不要',
  url: 'https://example.com/ar/',
  color: '#e52e2e',
  textColor: '#fffbe6',
};
const CAPTION = 'スマホのカメラで読み取ってください';

/** 名刺サイズ（91×55 mm）・300 dpi。紙の真ん中に横 2 枚・縦 5 枚 */
const CARD = { width: 1075, height: 650 };
const ORIGIN = { x: 165, y: 129 };
/** 4 mm（47.24 px）を下回らない px */
const SAFE = 48;

afterEach(() => {
  vi.restoreAllMocks();
});

type Rect = { fill: string; box: number[] };

/** 描いた物を、左上のカードの分だけにする。切る目印は除く */
function firstCard(rects: Rect[]) {
  return rects.filter(
    ({ fill, box: [x = 0, y = 0] }) =>
      ['#e52e2e', '#000000'].includes(fill) &&
      x < ORIGIN.x + CARD.width &&
      y < ORIGIN.y + CARD.height,
  );
}

describe('createCards', () => {
  it('A4・300 dpi の紙に、同じカードを横 2 枚・縦 5 枚、すき間なく真ん中に並べる', () => {
    const { toDataURL, texts, rects } = stubCanvas();
    expect(createCards(card)).toBe('data:image/png;base64,AA');
    const canvas = toDataURL.mock.contexts[0] as HTMLCanvasElement;
    expect([canvas.width, canvas.height]).toEqual([2480, 3508]);
    const panels = rects().filter((r) => r.fill === '#e52e2e');
    expect(panels).toHaveLength(10);
    const corners = panels.map(({ box: [x = 0, y = 0] }) => [x - SAFE, y - SAFE]);
    expect(corners).toEqual(
      [0, 1, 2, 3, 4].flatMap((row) =>
        [0, 1].map((column) => [ORIGIN.x + column * CARD.width, ORIGIN.y + row * CARD.height]),
      ),
    );
    const headings = texts().filter((t) => t.text === '宝探し');
    expect(headings).toHaveLength(10);
    headings.forEach((t, i) => {
      const [x = 0, y = 0] = corners[i] ?? [];
      const [x0 = 0, y0 = 0] = corners[0] ?? [];
      expect([t.x - x, t.y - y]).toEqual([(headings[0]?.x ?? 0) - x0, (headings[0]?.y ?? 0) - y0]);
    });
  });

  it('見出しと案内の文は色の面に開始ボタンの文字の色で、読み取り方は白地に黒で書く', () => {
    const { texts } = stubCanvas();
    createCards(card);
    const own = texts().filter((t) => t.x < ORIGIN.x + CARD.width && t.y < ORIGIN.y + CARD.height);
    expect(own.filter((t) => t.fill === '#fffbe6').map((t) => t.text)).toEqual([
      '宝探し',
      'アプリ不要',
    ]);
    const black = own.filter((t) => t.fill === '#000000');
    expect(black.map((t) => t.text).join('')).toBe(CAPTION);
    expect(own.every((t) => t.font.startsWith('700 '))).toBe(true);
  });

  it('案内の文が空なら描かず、見出しを面の真ん中に置く', () => {
    const { texts, rects } = stubCanvas();
    createCards({ ...card, message: '' });
    const [x = 0, y = 0, width = 0, height = 0] = firstCard(rects())[0]?.box ?? [];
    const heading = texts()[0];
    expect(texts().filter((t) => t.fill === '#fffbe6')).toHaveLength(10);
    expect(heading).toMatchObject({ text: '宝探し', x: x + width / 2, y: y + height / 2 });
  });

  it('切る目印の「＋」を、カードのすべての角に付ける', () => {
    const { rects } = stubCanvas();
    createCards(card);
    const marks = rects().filter((r) => r.fill === '#999999');
    // 角は 3 列 × 6 行。1 つの角に横と縦の 2 本
    expect(marks).toHaveLength(36);
    const centers = new Set(
      marks.map(({ box: [x = 0, y = 0, w = 0, h = 0] }) => `${x + w / 2},${y + h / 2}`),
    );
    const expected = [0, 1, 2].flatMap((column) =>
      [0, 1, 2, 3, 4, 5].map(
        (row) => `${ORIGIN.x + column * CARD.width},${ORIGIN.y + row * CARD.height}`,
      ),
    );
    expect([...centers].sort()).toEqual(expected.sort());
    // カードの中身を置く 4 mm 内側には届かない
    for (const { box } of marks) expect(Math.max(box[2] ?? 0, box[3] ?? 0) / 2).toBeLessThan(SAFE);
  });

  it.each(['https://example.com/ar/', `https://example.com/${'a'.repeat(280)}`])(
    'QR コードは中身と並びが同じで、まわりに 4 マスの余白がある',
    (url) => {
      const { rects, texts } = stubCanvas();
      createCards({ ...card, url });
      const { size, data } = QRCode.create(url, { errorCorrectionLevel: 'M' }).modules;
      const [panel, ...cells] = firstCard(rects());
      const [x0 = 0, y0 = 0, scale = 0] = cells[0]?.box ?? [];
      expect(Number.isInteger(scale)).toBe(true);
      const drawn = new Uint8Array(size * size);
      for (const { box } of cells) {
        const [x = 0, y = 0, w, h] = box;
        expect([w, h]).toEqual([scale, scale]);
        drawn[((y - y0) / scale) * size + (x - x0) / scale] = 1;
      }
      expect([...drawn]).toEqual([...data]);
      // 約 34 mm（400 px）に、余白を含めて収まるいちばん大きなマス
      expect(scale).toBe(Math.floor(400 / (size + 8)));
      const quiet = scale * 4;
      const [px = 0, , pw = 0] = panel?.box ?? [];
      expect(x0 - quiet).toBeGreaterThanOrEqual(px + pw);
      expect(x0 + scale * size).toBeLessThanOrEqual(ORIGIN.x + CARD.width - SAFE);
      expect(y0).toBeGreaterThanOrEqual(ORIGIN.y + SAFE);
      const caption = texts().find((t) => t.fill === '#000000');
      expect((caption?.y ?? 0) - fontSize(caption?.font ?? '') / 2).toBeGreaterThanOrEqual(
        y0 + scale * size + quiet,
      );
    },
  );

  it('10 枚とも同じ QR コードを、カードの同じ場所に描く', () => {
    const { rects } = stubCanvas();
    createCards(card);
    const cells = rects().filter((r) => r.fill === '#000000');
    const count = cells.length / 10;
    const first = cells.slice(0, count).map((c) => c.box);
    for (let i = 0; i < 10; i += 1) {
      const dx = (i % 2) * CARD.width;
      const dy = Math.floor(i / 2) * CARD.height;
      const own = cells.slice(i * count, (i + 1) * count);
      expect(own.map(({ box: [x = 0, y = 0, w, h] }) => [x - dx, y - dy, w, h])).toEqual(first);
    }
  });

  it.each(['案'.repeat(60), ''])(
    '上限の長さでも、文字は全部残り、面からはみ出さず重ならない',
    (message) => {
      const { texts, rects } = stubCanvas();
      createCards({ ...card, heading: '宝'.repeat(40), message });
      const [x = 0, y = 0, width = 0, height = 0] = firstCard(rects())[0]?.box ?? [];
      const own = texts()
        .filter((t) => t.x < ORIGIN.x + CARD.width && t.y < ORIGIN.y + CARD.height)
        .map((t) => {
          const size = fontSize(t.font);
          const half = square(t.text, size) / 2;
          return {
            ...t,
            left: t.x - half,
            right: t.x + half,
            top: t.y - size / 2,
            bottom: t.y + size / 2,
          };
        });
      const panel = own.filter((t) => t.fill === '#fffbe6');
      expect(panel.map((t) => t.text).join('')).toBe('宝'.repeat(40) + message);
      for (const t of panel) {
        expect(t.left).toBeGreaterThan(x);
        expect(t.right).toBeLessThan(x + width);
        expect(t.top).toBeGreaterThan(y);
        expect(t.bottom).toBeLessThan(y + height);
      }
      panel.slice(1).forEach((t, i) => {
        expect(t.top).toBeGreaterThanOrEqual(panel[i]?.bottom ?? 0);
      });
      const caption = own.filter((t) => t.fill === '#000000');
      for (const t of caption) {
        expect(t.left).toBeGreaterThan(x + width);
        expect(t.right).toBeLessThanOrEqual(ORIGIN.x + CARD.width - SAFE);
        expect(t.bottom).toBeLessThanOrEqual(ORIGIN.y + CARD.height - SAFE);
      }
    },
  );

  it('絵を作れないときは失敗を伝える', () => {
    const { toDataURL } = stubCanvas();
    toDataURL.mockReturnValue('data:,');
    expect(() => createCards(card)).toThrow('画像を作れません');
  });
});
