import QRCode from 'qrcode';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fontSize, square, stubCanvas } from '../../../test/canvas';
import { createPop } from './printPop';
import type { Poster } from './printPoster';

const pop: Poster = {
  heading: '宝探し',
  message: 'アプリ不要',
  url: 'https://example.com/ar/',
  color: '#e52e2e',
  textColor: '#fffbe6',
};
const mm = (length: number) => Math.round((length * 300) / 25.4);
/** 上から のりしろ 27 mm・裏 100 mm・表 100 mm・底 70 mm */
const FOLDS = [mm(27), mm(127), mm(227)] as const;
const PAPER = { width: 2480, height: 3508 };
const BACK = { top: FOLDS[0], bottom: FOLDS[1] };
const FRONT = { top: FOLDS[1], bottom: FOLDS[2] };
const GRAY = '#737373';

afterEach(() => {
  vi.restoreAllMocks();
});

type Face = typeof FRONT;
const within = (face: Face, y: number) => y > face.top && y < face.bottom;

/** 紙の上の場所を、紙を 180 度回したときの場所に直す */
const turn = ([x = 0, y = 0, w = 0, h = 0]: number[]) => [
  PAPER.width - x - w,
  PAPER.height - y - h,
  w,
  h,
];

function draw(overrides: Partial<Poster> = {}) {
  const { texts, rects, toDataURL } = stubCanvas();
  const png = createPop({ ...pop, ...overrides });
  const inFace = (face: Face) => ({
    texts: texts().filter((t) => within(face, t.y)),
    panel: rects().find((r) => r.fill === '#e52e2e' && within(face, r.box[1] ?? 0))?.box ?? [],
    cells: rects()
      .filter((r) => r.fill === '#000000' && within(face, r.box[1] ?? 0))
      .map((r) => r.box),
  });
  return { png, toDataURL, texts, rects, front: inFace(FRONT), back: inFace(BACK) };
}

describe('createPop', () => {
  it('A4・300 dpi の紙を作る', () => {
    const { png, toDataURL } = draw();
    expect(png).toBe('data:image/png;base64,AA');
    const canvas = toDataURL.mock.contexts[0] as HTMLCanvasElement;
    expect([canvas.width, canvas.height]).toEqual([2480, 3508]);
  });

  it('折る所 3 か所に、紙の幅いっぱいの点線を引く', () => {
    const lines = draw()
      .rects()
      .filter((r) => r.fill === '#999999')
      .map((r) => r.box);
    const heights = new Set(lines.map(([, y = 0, , h = 0]) => y + h / 2));
    expect([...heights]).toEqual([...FOLDS]);
    for (const fold of FOLDS) {
      const dashes = lines.filter(([, y = 0, , h = 0]) => y + h / 2 === fold);
      expect(dashes.length).toBeGreaterThan(20);
      expect(dashes[0]?.[0]).toBe(0);
      const [x = 0, , w = 0] = dashes.at(-1) ?? [];
      expect(x + w * 2).toBeGreaterThanOrEqual(PAPER.width);
    }
  });

  it('表の面は正しい向き、裏の面は逆さで、180 度回すと表と同じ並びになる', () => {
    const { front, back } = draw();
    expect(front.texts.map((t) => t.text).slice(0, 2)).toEqual(['宝探し', 'アプリ不要']);
    expect(front.texts.every((t) => !t.turned)).toBe(true);
    expect(back.texts.every((t) => t.turned)).toBe(true);
    expect(back.texts.map((t) => [t.text, t.font, t.fill])).toEqual(
      front.texts.map((t) => [t.text, t.font, t.fill]),
    );
    // 裏の面を回した後の上の端と、表の面の上の端の差
    const shift = FRONT.top - (PAPER.height - BACK.bottom);
    const moved = (box: number[]) => {
      const [x = 0, y = 0, w = 0, h = 0] = turn(box);
      return [x, y + shift, w, h];
    };
    expect(moved(back.panel)).toEqual(front.panel);
    expect(back.cells.map(moved)).toEqual(front.cells);
    expect(back.texts.map((t) => moved([t.x, t.y, 0, 0]).slice(0, 2))).toEqual(
      front.texts.map((t) => [t.x, t.y]),
    );
  });

  it('見出しと案内の文は色の面に開始ボタンの文字の色で、読み取り方は白地に黒で書く', () => {
    const { front } = draw();
    expect(front.texts.filter((t) => t.fill === '#fffbe6').map((t) => t.text)).toEqual([
      '宝探し',
      'アプリ不要',
    ]);
    const caption = front.texts.filter((t) => t.fill === '#000000');
    expect(caption.map((t) => t.text)).toEqual(['スマホのカメラで', '読み取ってください']);
  });

  it('案内の文が空なら描かず、見出しを面の真ん中に置く', () => {
    const { front } = draw({ message: '' });
    const [x = 0, y = 0, w = 0, h = 0] = front.panel;
    const own = front.texts.filter((t) => t.fill === '#fffbe6');
    expect(own).toHaveLength(1);
    expect(own[0]).toMatchObject({ text: '宝探し', x: x + w / 2, y: y + h / 2 });
  });

  it('のりしろと底の面に、組み立て方を灰色で書く', () => {
    const gray = draw()
      .texts()
      .filter((t) => t.fill === GRAY);
    const tab = gray.filter((t) => t.y < BACK.top);
    const base = gray.filter((t) => t.y > FRONT.bottom);
    expect(tab.map((t) => t.text)).toEqual(['のりしろ']);
    expect(base.map((t) => t.text)).toEqual([
      '① 印刷した面を外側にして、3 本の点線で折る',
      '② 「のりしろ」にのりを付けて、この面の内側に貼る',
    ]);
    expect(tab.length + base.length).toBe(gray.length);
    for (const t of base) expect(t.y + fontSize(t.font) / 2).toBeLessThan(PAPER.height);
  });

  it.each(['https://example.com/ar/', `https://example.com/${'a'.repeat(280)}`])(
    'QR コードは中身と並びが同じで、まわりに 4 マスの余白がある',
    (url) => {
      const { front } = draw({ url });
      const { size, data } = QRCode.create(url, { errorCorrectionLevel: 'M' }).modules;
      const [x0 = 0, y0 = 0, scale = 0] = front.cells[0] ?? [];
      expect(Number.isInteger(scale)).toBe(true);
      const drawn = new Uint8Array(size * size);
      for (const [x = 0, y = 0, w, h] of front.cells) {
        expect([w, h]).toEqual([scale, scale]);
        drawn[((y - y0) / scale) * size + (x - x0) / scale] = 1;
      }
      expect([...drawn]).toEqual([...data]);
      // 約 68 mm（800 px）に、余白を含めて収まるいちばん大きなマス
      expect(scale).toBe(Math.floor(800 / (size + 8)));
      const quiet = scale * 4;
      const [px = 0, , pw = 0] = front.panel;
      expect(x0 - quiet).toBeGreaterThanOrEqual(px + pw);
      expect(x0 + scale * size).toBeLessThanOrEqual(PAPER.width - mm(10));
      expect(y0).toBeGreaterThanOrEqual(FRONT.top + mm(6));
      const caption = front.texts.find((t) => t.fill === '#000000');
      expect((caption?.y ?? 0) - fontSize(caption?.font ?? '') / 2).toBeGreaterThanOrEqual(
        y0 + scale * size + quiet,
      );
    },
  );

  it.each(['案'.repeat(60), ''])(
    '上限の長さでも、文字は全部残り、面からはみ出さず重ならない',
    (message) => {
      const { front } = draw({ heading: '宝'.repeat(40), message });
      const [x = 0, y = 0, width = 0, height = 0] = front.panel;
      expect(x).toBeGreaterThanOrEqual(mm(10));
      expect(y).toBeGreaterThanOrEqual(FRONT.top + mm(6));
      expect(y + height).toBeLessThanOrEqual(FRONT.bottom - mm(6));
      const own = front.texts.map((t) => {
        const size = fontSize(t.font);
        const half = square(t.text, size) / 2;
        return {
          ...t,
          left: t.x - half,
          right: t.x + half,
          top: t.y - size / 2,
          end: t.y + size / 2,
        };
      });
      const panel = own.filter((t) => t.fill === '#fffbe6');
      expect(panel.map((t) => t.text).join('')).toBe('宝'.repeat(40) + message);
      for (const t of panel) {
        expect(t.left).toBeGreaterThan(x);
        expect(t.right).toBeLessThan(x + width);
        expect(t.top).toBeGreaterThan(y);
        expect(t.end).toBeLessThan(y + height);
      }
      panel.slice(1).forEach((t, i) => {
        expect(t.top).toBeGreaterThanOrEqual(panel[i]?.end ?? 0);
      });
      for (const t of own.filter((o) => o.fill === '#000000')) {
        expect(t.left).toBeGreaterThan(x + width);
        expect(t.right).toBeLessThanOrEqual(PAPER.width - mm(10));
        expect(t.end).toBeLessThanOrEqual(FRONT.bottom - mm(6));
      }
    },
  );

  it('絵を作れないときは失敗を伝える', () => {
    const { toDataURL } = stubCanvas();
    toDataURL.mockReturnValue('data:,');
    expect(() => createPop(pop)).toThrow('画像を作れません');
  });
});
