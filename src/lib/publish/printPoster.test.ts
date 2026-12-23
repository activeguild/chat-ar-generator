import QRCode from 'qrcode';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPoster, fitText, type Poster, posterStyle, splitWords } from './printPoster';

/** 1 文字の幅が、文字の大きさと同じ書体 */
const square = (text: string, size: number) => [...text].length * size;

const poster: Poster = {
  heading: 'みんなの宝探し',
  message: 'アプリ不要',
  url: 'https://example.com/ar/',
  color: '#e52e2e',
  textColor: '#fffbe6',
};

type Call =
  | { kind: 'rect'; fill: string; box: number[] }
  | { kind: 'text'; fill: string; font: string; text: string; x: number; y: number };

/** 描いた物を記録するキャンバス。文字の幅は square と同じ */
function stubCanvas(png = 'data:image/png;base64,AA') {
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

const fontSize = (font: string) => Number(/(\d+)px/.exec(font)?.[1]);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('posterStyle', () => {
  it('タイトルと、LP の開始ボタンの色を使う', () => {
    const config = { title: '宝探し', lp: { buttonColor: '#112233', buttonTextColor: '#ffffff' } };
    expect(posterStyle(config as Parameters<typeof posterStyle>[0])).toEqual({
      title: '宝探し',
      color: '#112233',
      textColor: '#ffffff',
    });
  });
});

describe('splitWords', () => {
  it('句読点と閉じ括弧は前の語に、開き括弧は次の語に付ける', () => {
    const words = splitWords('春の「宝探し」、開催！');
    expect(words.join('')).toBe('春の「宝探し」、開催！');
    expect(words.some((word) => /^[」、！]/.test(word))).toBe(false);
    expect(words.some((word) => word.endsWith('「'))).toBe(false);
    expect(words.length).toBeGreaterThan(2);
  });

  it('「スマ」「ホ」に分かれる語と、助詞・語尾の前では分けない', () => {
    const words = splitWords('スマホのブラウザで AR を体験できます');
    expect(words.join('')).toBe('スマホのブラウザで AR を体験できます');
    expect(words).toContain('できます');
    expect(words[0]).toMatch(/^スマホの/);
  });

  it.each([
    ['デジタルスタンプラリースペシャルキャンペーン', 200],
    ['みんなでさがそうまちのたからもの', 200],
    ['春のミュージアムスマホガイド', 260],
    ['夏のキャンペーンスマホ参加', 260],
    ['遊園地へようこそこの夏の宝探し', 260],
  ])('「%s」は、語の切れ目で折って大きく描く', (text, least) => {
    const words = splitWords(text);
    expect(words.join('')).toBe(text);
    const { size, lines } = fitText(text, { width: 2080, height: 800, max: 260, min: 120 }, square);
    expect(size).toBeGreaterThanOrEqual(least);
    expect(lines.length).toBeGreaterThan(1);
    // どの行の終わりも、語の終わり
    const ends = words.map((_, i) => words.slice(0, i + 1).join('').length);
    lines.forEach((_, i) => {
      expect(ends).toContain(lines.slice(0, i + 1).join('').length);
    });
  });

  it('次の語に付く「この」「お」は、前の語につながない', () => {
    expect(splitWords('ようこそこの夏').some((word) => /.この$/.test(word))).toBe(false);
    expect(splitWords('動物園の人気者がお出迎え').some((word) => /.お$/.test(word))).toBe(false);
  });

  it('英字と空白の後の助詞も、行の頭に残さない', () => {
    expect(splitWords('水族館で AR を楽しもう')).not.toContain('を');
    expect(splitWords('目の前に AR が現れます')).not.toContain('が');
  });

  it('文の切れ目の後は、短いひらがなでも分ける', () => {
    expect(splitWords('夏だ！いこう。ぜひ').at(-1)).toBe('ぜひ');
  });

  it('空の文字は 0 語', () => {
    expect(splitWords('')).toEqual([]);
  });
});

describe('fitText', () => {
  const box = { width: 100, height: 60, max: 20, min: 10 };

  it('収まるなら、いちばん大きな大きさの 1 行にする', () => {
    expect(fitText('ABCDE', box, square)).toEqual({ size: 20, lines: ['ABCDE'] });
  });

  it('語の途中では折らずに折り返し、行の端の空白は除く', () => {
    expect(fitText('ABC DEF', box, square)).toEqual({ size: 20, lines: ['ABC', 'DEF'] });
  });

  it('高さに収まらなければ小さくする', () => {
    // 20 では 3 行 × 26 = 78 で高さ 60 を超え、15 では「AAAA BB」の 2 行に収まらず 3 行で 58.5
    const { size, lines } = fitText('AAAA BBBB CCCC', box, square);
    expect(size).toBe(15);
    expect(lines).toEqual(['AAAA', 'BBBB', 'CCCC']);
  });

  it('長い 1 語は、小さくしても入らないときだけ文字ごとに折る', () => {
    expect(fitText('A'.repeat(10), box, square)).toEqual({ size: 10, lines: ['A'.repeat(10)] });
    expect(fitText('A'.repeat(11), box, square)).toEqual({
      size: 15,
      lines: ['A'.repeat(6), 'A'.repeat(5)],
    });
  });

  it('どうしても入らないときは、いちばん小さな大きさで全部の文字を残す', () => {
    const { size, lines } = fitText('A'.repeat(60), box, square);
    expect(size).toBe(10);
    expect(lines.join('')).toBe('A'.repeat(60));
  });
});

describe('createPoster', () => {
  it('A4・300 dpi の紙に、帯・見出し・案内・読み取り方・URL を上から描く', () => {
    const { toDataURL, texts, rects } = stubCanvas();
    expect(createPoster(poster)).toBe('data:image/png;base64,AA');
    const canvas = toDataURL.mock.contexts[0] as HTMLCanvasElement;
    expect([canvas.width, canvas.height]).toEqual([2480, 3508]);
    expect(toDataURL).toHaveBeenCalledWith('image/png');
    expect(rects().slice(0, 2)).toEqual([
      { kind: 'rect', fill: '#ffffff', box: [0, 0, 2480, 3508] },
      { kind: 'rect', fill: '#e52e2e', box: [0, 0, 2480, 1000] },
    ]);
    const lines = texts();
    expect(lines.map((c) => c.text)).toEqual([
      'みんなの宝探し',
      'アプリ不要',
      'スマホのカメラで QR コードを読み取ってください',
      'https://example.com/ar/',
    ]);
    expect(lines.map((c) => c.fill)).toEqual(['#fffbe6', '#000000', '#000000', '#000000']);
    expect(lines.every((c) => c.x === 1240)).toBe(true);
    expect(lines[0]?.y).toBe(500);
    expect(lines[0]?.font).toMatch(/^700 260px /);
    expect(lines[3]?.font).toMatch(/^400 60px /);
  });

  it('案内の文が空なら描かない', () => {
    const { texts } = stubCanvas();
    createPoster({ ...poster, message: '' });
    expect(texts()).toHaveLength(3);
  });

  it.each(['https://example.com/ar/', `https://example.com/${'a'.repeat(280)}`])(
    'QR コードのマスは同じ整数の px で、中身と並びが同じ',
    (url) => {
      const { rects } = stubCanvas();
      createPoster({ ...poster, url });
      const { size, data } = QRCode.create(url, { errorCorrectionLevel: 'M' }).modules;
      const cells = rects().slice(2);
      const [x0 = 0, y0 = 0, scale = 0] = cells[0]?.box ?? [];
      expect(Number.isInteger(scale)).toBe(true);
      const drawn = new Uint8Array(size * size);
      for (const { fill, box } of cells) {
        const [x = 0, y = 0, w, h] = box;
        expect([fill, w, h]).toEqual(['#000000', scale, scale]);
        drawn[((y - y0) / scale) * size + (x - x0) / scale] = 1;
      }
      expect([...drawn]).toEqual([...data]);
      // 約 11 cm（300 dpi で 1300 px）に、余白 4 マスずつを含めて収まる
      expect(scale * (size + 8)).toBeLessThanOrEqual(1300);
      expect(scale * (size + 8)).toBeGreaterThan(1300 - size - 8);
      expect(Math.abs(x0 + (scale * size) / 2 - 1240)).toBeLessThanOrEqual(0.5);
    },
  );

  it('上限の長さでも、文字は全部残り、帯・紙・ほかの物と重ならない', () => {
    const { texts, rects } = stubCanvas();
    const url = `https://example.com/${'a'.repeat(280)}`;
    createPoster({ ...poster, heading: '宝'.repeat(40), message: '案'.repeat(60), url });
    const lines = texts().map((c) => {
      const size = fontSize(c.font);
      return { ...c, width: square(c.text, size), top: c.y - size / 2, bottom: c.y + size / 2 };
    });
    expect(lines.map((c) => c.text).join('')).toBe(
      `${'宝'.repeat(40)}${'案'.repeat(60)}スマホのカメラで QR コードを読み取ってください${url}`,
    );
    for (const line of lines) expect(line.width).toBeLessThanOrEqual(2080);
    lines.slice(1).forEach((line, i) => {
      expect(line.top).toBeGreaterThanOrEqual(lines[i]?.bottom ?? 0);
    });
    const heading = lines.filter((c) => c.text.startsWith('宝'));
    expect(heading.at(-1)?.bottom).toBeLessThan(1000);
    const message = lines.filter((c) => c.text.startsWith('案'));
    expect(message[0]?.top).toBeGreaterThan(1000);
    const qr = rects().slice(2);
    const cell = qr[0]?.box[2] ?? 0;
    const tops = qr.map((c) => c.box[1] ?? 0);
    // 規格が求める 4 マス分の余白に、文字が入らない
    expect(message.at(-1)?.bottom).toBeLessThan(Math.min(...tops) - cell * 4);
    const caption = lines.find((c) => c.text.startsWith('スマホ'));
    expect(caption?.top).toBeGreaterThan(Math.max(...tops) + cell * 5);
    expect(lines.at(-1)?.bottom).toBeLessThan(3400);
  });

  it('キャンバスを使えない・絵を作れないときは失敗を伝える', () => {
    const { getContext, toDataURL } = stubCanvas();
    toDataURL.mockReturnValue('data:,');
    expect(() => createPoster(poster)).toThrow('ポスターの画像を作れません');
    getContext.mockReturnValue(null);
    expect(() => createPoster(poster)).toThrow('キャンバスを使えません');
  });
});
