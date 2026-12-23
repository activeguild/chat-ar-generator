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
