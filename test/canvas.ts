import { vi } from 'vitest';

/** 1 文字の幅が、文字の大きさと同じ書体 */
export const square = (text: string, size: number) => [...text].length * size;

type Call =
  | { kind: 'rect'; fill: string; box: number[] }
  | {
      kind: 'text';
      fill: string;
      font: string;
      text: string;
      x: number;
      y: number;
      turned: boolean;
    }
  | { kind: 'image'; image: unknown; from: number[]; to: number[]; turned: boolean };

/** 描いた物を記録するキャンバス。文字の幅は square と同じ */
export function stubCanvas(png = 'data:image/png;base64,AA') {
  const calls: Call[] = [];
  let to = { a: 1, e: 0, f: 0 };
  const g = {
    fillStyle: '',
    font: '',
    textAlign: '',
    textBaseline: '',
    // 180 度回した所に描いた物は、紙の上の場所（四角と絵は左上から）に直して記録する
    setTransform: (a: number, _b: number, _c: number, _d: number, e: number, f: number) => {
      to = { a, e, f };
    },
    fillRect: (x: number, y: number, w: number, h: number) => {
      const [left, top] = to.a < 0 ? [to.e - x - w, to.f - y - h] : [to.e + x, to.f + y];
      calls.push({ kind: 'rect', fill: g.fillStyle, box: [left, top, w, h] });
    },
    fillText: (text: string, x: number, y: number) =>
      calls.push({
        kind: 'text',
        fill: g.fillStyle,
        font: g.font,
        text,
        x: to.e + to.a * x,
        y: to.f + to.a * y,
        turned: to.a < 0,
      }),
    drawImage: (image: unknown, ...box: number[]) => {
      const [x = 0, y = 0, w = 0, h = 0] = box.slice(4);
      const turned = to.a < 0;
      const [left, top] = turned ? [to.e - x - w, to.f - y - h] : [to.e + x, to.f + y];
      calls.push({ kind: 'image', image, from: box.slice(0, 4), to: [left, top, w, h], turned });
    },
    measureText: (text: string) => ({ width: square(text, fontSize(g.font)) }),
  };
  const getContext = vi
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue(g as unknown as null);
  const toDataURL = vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(png);
  const texts = () => calls.filter((c) => c.kind === 'text');
  const rects = () => calls.filter((c) => c.kind === 'rect');
  const images = () => calls.filter((c) => c.kind === 'image');
  return { g, getContext, toDataURL, texts, rects, images };
}

export const fontSize = (font: string) => Number(/(\d+)px/.exec(font)?.[1]);
