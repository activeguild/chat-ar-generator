import { vi } from 'vitest';

/** 1 文字の幅が、文字の大きさと同じ書体 */
export const square = (text: string, size: number) => [...text].length * size;

type Call =
  | { kind: 'rect'; fill: string; box: number[] }
  | { kind: 'text'; fill: string; font: string; text: string; x: number; y: number };

/** 描いた物を記録するキャンバス。文字の幅は square と同じ */
export function stubCanvas(png = 'data:image/png;base64,AA') {
  const calls: Call[] = [];
  const g = {
    fillStyle: '',
    font: '',
    textAlign: '',
    textBaseline: '',
    fillRect: (...box: number[]) => calls.push({ kind: 'rect', fill: g.fillStyle, box }),
    fillText: (text: string, x: number, y: number) =>
      calls.push({ kind: 'text', fill: g.fillStyle, font: g.font, text, x, y }),
    measureText: (text: string) => ({ width: square(text, fontSize(g.font)) }),
  };
  const getContext = vi
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue(g as unknown as null);
  const toDataURL = vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(png);
  const texts = () => calls.filter((c) => c.kind === 'text');
  const rects = () => calls.filter((c) => c.kind === 'rect');
  return { g, getContext, toDataURL, texts, rects };
}

export const fontSize = (font: string) => Number(/(\d+)px/.exec(font)?.[1]);
