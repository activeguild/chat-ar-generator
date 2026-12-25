import { afterEach, describe, expect, it, vi } from 'vitest';
import { fontSize, square, stubCanvas } from '../../../test/canvas';
import { createShareCard } from './shareCard';

afterEach(() => {
  vi.restoreAllMocks();
});

const style = { title: '宝探し', color: '#e52e2e', textColor: '#fffbe6' };

describe('createShareCard', () => {
  it('1200 × 630 の画像に、LP の色の地のタイトルと、白い帯の案内を描く', () => {
    const { toDataURL, texts, rects } = stubCanvas();
    expect(createShareCard(style)).toBe('data:image/png;base64,AA');
    const canvas = toDataURL.mock.contexts[0] as HTMLCanvasElement;
    expect([canvas.width, canvas.height]).toEqual([1200, 630]);
    expect(rects()).toEqual([
      { kind: 'rect', fill: '#ffffff', box: [0, 0, 1200, 630] },
      { kind: 'rect', fill: '#e52e2e', box: [0, 0, 1200, 500] },
    ]);
    expect(texts().map((c) => [c.text, c.fill, c.x, c.y])).toEqual([
      ['宝探し', '#fffbe6', 600, 250],
      ['アプリ不要・スマホのブラウザで体験できる AR', '#000000', 600, 565],
    ]);
  });

  it('いちばん長いタイトル（40 文字）でも全部の文字が残り、地の色の中に収まる', () => {
    const { texts } = stubCanvas();
    createShareCard({ ...style, title: '宝'.repeat(40) });
    const lines = texts().slice(0, -1);
    expect(lines.map((c) => c.text).join('')).toBe('宝'.repeat(40));
    for (const { text, font, y } of lines) {
      expect(square(text, fontSize(font))).toBeLessThanOrEqual(1040);
      expect(y - fontSize(font) / 2).toBeGreaterThan(0);
      expect(y + fontSize(font) / 2).toBeLessThan(500);
    }
  });
});

describe('絵の入ったカード', () => {
  const image = (width: number, height: number) =>
    Object.assign(new Image(), { width, height }) as HTMLImageElement;
  const scene = { kind: 'scene', image: image(6144, 3072) } as const;
  const long = { ...style, title: '宝'.repeat(40) };

  it('360 度の背景は、正面の 120 度を左右いっぱいに、ゆがめずに描き、下の帯にタイトルを書く', () => {
    const { images, texts, rects } = stubCanvas();
    expect(createShareCard(style, scene)).toBe('data:image/png;base64,AA');
    expect(images()).toHaveLength(1);
    const [drawn] = images();
    expect(drawn?.image).toBe(scene.image);
    expect(drawn?.to).toEqual([0, 0, 1200, 400]);
    const [sx, sy = 0, sw = 0, sh = 0] = drawn?.from ?? [];
    expect([sx, sw]).toEqual([2048, 2048]);
    expect(sy + sh / 2).toBeCloseTo(1536);
    expect(sw / sh).toBeCloseTo(3);
    expect(rects()).toEqual([
      { kind: 'rect', fill: '#ffffff', box: [0, 0, 1200, 630] },
      { kind: 'rect', fill: '#e52e2e', box: [0, 400, 1200, 160] },
    ]);
    expect(texts().map((c) => [c.text, c.fill, c.x, c.y])).toEqual([
      ['宝探し', '#fffbe6', 600, 480],
      ['アプリ不要・スマホのブラウザで体験できる AR', '#000000', 600, 595],
    ]);
  });

  it('選んだ正面の向きを中央にする（background-front.md の R5）', () => {
    const { images } = stubCanvas();
    createShareCard(style, { ...scene, turn: -90 });
    expect(images()[0]?.from.slice(0, 1)).toEqual([512]);
  });

  it.each([
    ['縦長', 900, 1200],
    ['横長', 1200, 900],
    ['とても横長', 4096, 480],
  ])('かざす画像（%s）は、全体を左に、白いふちを付けて、ゆがめずに描く', (_, width, height) => {
    const { images, rects, texts } = stubCanvas();
    createShareCard(style, { kind: 'target', image: image(width, height) });
    const [drawn] = images();
    expect(drawn?.from).toEqual([0, 0, width, height]);
    const [x = 0, y = 0, w = 0, h = 0] = drawn?.to ?? [];
    expect(w / h).toBeCloseTo(width / height);
    expect([x + w / 2, y + h / 2]).toEqual([300, 250]);
    expect(Math.abs(w - 480) < 0.01 || Math.abs(h - 420) < 0.01).toBe(true);
    expect(rects().slice(1)).toEqual([
      { kind: 'rect', fill: '#e52e2e', box: [0, 0, 1200, 500] },
      { kind: 'rect', fill: '#ffffff', box: [x - 12, y - 12, w + 24, h + 24] },
    ]);
    expect(texts().map((c) => [c.text, c.fill, c.x, c.y])).toEqual([
      ['宝探し', '#fffbe6', 860, 250],
      ['アプリ不要・スマホのブラウザで体験できる AR', '#000000', 600, 565],
    ]);
  });

  it('全角より幅の広い文字（絵文字）が混ざった 40 文字でも、帯の中に収まる', () => {
    const { g, texts } = stubCanvas();
    g.measureText = (text: string) => ({ width: square(text, fontSize(g.font)) * 1.25 });
    const title = `⭐⭐⭐⭐${'宝'.repeat(36)}`;
    createShareCard({ ...style, title }, scene);
    const lines = texts().slice(0, -1);
    expect(lines.map((c) => c.text).join('')).toBe(title);
    for (const { font, y } of lines) {
      expect(y - fontSize(font) / 2).toBeGreaterThan(400);
      expect(y + fontSize(font) / 2).toBeLessThan(560);
    }
  });

  it.each([
    ['scene', { left: 0, right: 1200, top: 400, bottom: 560 }],
    ['target', { left: 552, right: 1200, top: 0, bottom: 500 }],
  ] as const)(
    'いちばん長いタイトル（40 文字）でも、全部の文字が場所に収まる（%s）',
    (kind, area) => {
      const { texts } = stubCanvas();
      createShareCard(long, { kind, image: image(1200, 900) });
      const lines = texts().slice(0, -1);
      expect(lines.map((c) => c.text).join('')).toBe(long.title);
      for (const { text, font, x, y } of lines) {
        const size = fontSize(font);
        const half = square(text, size) / 2;
        expect(x - half).toBeGreaterThan(area.left);
        expect(x + half).toBeLessThan(area.right);
        expect(y - size / 2).toBeGreaterThan(area.top);
        expect(y + size / 2).toBeLessThan(area.bottom);
      }
    },
  );
});
