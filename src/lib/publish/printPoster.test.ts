import QRCode from 'qrcode';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fontSize, square, stubCanvas } from '../../../test/canvas';
import type { ArConfig } from '../ar/config';
import {
  createPoster,
  fitText,
  loadPicture,
  type Poster,
  posterStyle,
  splitWords,
} from './printPoster';

const poster: Poster = {
  heading: 'みんなの宝探し',
  message: 'アプリ不要',
  url: 'https://example.com/ar/',
  color: '#e52e2e',
  textColor: '#fffbe6',
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('posterStyle', () => {
  const lp = { buttonColor: '#112233', buttonTextColor: '#ffffff' };
  const style = (config: object) => posterStyle({ title: '宝探し', lp, ...config } as ArConfig);

  it('タイトルと、LP の開始ボタンの色と、360 度の背景の画像を使う', () => {
    expect(style({ background: { type: 'scene', scene: 'sakura-day' } })).toEqual({
      title: '宝探し',
      color: '#112233',
      textColor: '#ffffff',
      picture: { kind: 'scene', file: 'scene-sakura-day.jpg' },
    });
    expect(style({ background: { type: 'image', file: 'image-2.png' } }).picture).toEqual({
      kind: 'scene',
      file: 'image-2.png',
    });
  });

  it('画像トラッキングは、かざす画像を使う', () => {
    expect(style({ arType: 'imageTracking', target: { file: 'image-1.jpg' } }).picture).toEqual({
      kind: 'target',
      file: 'image-1.jpg',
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

  it('語の区切りは、ブラウザの分け方のまま変えない', () => {
    const text = '動物園の人気者がお出迎え';
    const segments = new Intl.Segmenter('ja', { granularity: 'word' }).segment(text);
    expect(splitWords(text)).toEqual(Array.from(segments, ({ segment }) => segment));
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

  it('いちばん小さな大きさまで、語の途中で折らずに入らないかを試す', () => {
    const { size, lines } = fitText('AAAAAAAA BBBBBBBB', { ...box, min: 12 }, square);
    expect({ size, lines }).toEqual({ size: 12, lines: ['AAAAAAAA', 'BBBBBBBB'] });
  });

  it('noScrap を付けると、最後の行が 3 文字までの切れ端のとき、前の行の終わりの語だけを移す', () => {
    const wide = { width: 200, height: 80, max: 20, min: 20, noScrap: true };
    const lines = (text: string, noScrap = true) =>
      fitText(text, { ...wide, noScrap }, square).lines;
    expect(lines('AAAA BB CC DD', false)).toEqual(['AAAA BB CC', 'DD']);
    expect(lines('AAAA BB CC DD')).toEqual(['AAAA BB', 'CC DD']);
    expect(lines('AAAA BB CC DDD')).toEqual(['AAAA BB', 'CC DDD']);
    // 上の行の折り目は変えない
    expect(lines('AAAAAA BBB CCCCCC DDD EE')).toEqual(['AAAAAA BBB', 'CCCCCC', 'DDD EE']);
  });

  it('切れ端かどうかは、幅ではなく文字の数で決める（絵文字は全角の文字より幅が広い）', () => {
    const box = { width: 200, height: 80, max: 20, min: 20, noScrap: true };
    const measure = (text: string, size: number) => square(text, size) * 1.25;
    expect(fitText('AAAA BB C🎉', box, measure).lines).toEqual(['AAAA', 'BB C🎉']);
  });

  it.each([
    ['会場のポスターをスマホで見る', ['会場のポスターを', 'スマホで見る']],
    ['ご家族でスマートフォンで見て', ['ご家族で', 'スマートフォンで見て']],
  ])('切れ端を無くすときに、カタカナの語の途中で折らない（%s）', (text, expected) => {
    const measure = (line: string, size: number) => square(line, size);
    const plain = { width: (expected.join('').length - 3) * 20, height: 80, max: 20, min: 20 };
    expect(fitText(text, plain, measure).lines.at(-1)?.length).toBeLessThanOrEqual(3);
    expect(fitText(text, { ...plain, noScrap: true }, measure).lines).toEqual(expected);
  });

  it('カタカナの語が前の行の全部なら、折り返しを変えない', () => {
    const box = { width: 160, height: 80, max: 20, min: 20, noScrap: true };
    expect(fitText('スマートフォンで見て', box, square).lines).toEqual([
      'スマートフォンで',
      '見て',
    ]);
  });

  it('noScrap を付けても、切れ端が無いとき・1 行のとき・移せる語が無いときは、折り返しを変えない', () => {
    const wide = { width: 200, height: 60, max: 20, min: 20, noScrap: true };
    const lines = (text: string) => fitText(text, wide, square).lines;
    expect(lines('AAAA BB CC DDDD')).toEqual(['AAAA BB CC', 'DDDD']);
    expect(lines('AB')).toEqual(['AB']);
    expect(lines('AAAAAAAAAA BB')).toEqual(['AAAAAAAAAA', 'BB']);
    // 長い語を移すと最後の行が枠からはみ出す
    expect(lines('AAAAAAAAA BB')).toEqual(['AAAAAAAAA', 'BB']);
    expect(lines('A BBBBBBBB CC')).toEqual(['A BBBBBBBB', 'CC']);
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
    expect(() => createPoster(poster)).toThrow('画像を作れません');
    getContext.mockReturnValue(null);
    expect(() => createPoster(poster)).toThrow('キャンバスを使えません');
  });
});

describe('絵の入ったポスター', () => {
  const image = (width: number, height: number) =>
    Object.assign(new Image(), { width, height }) as HTMLImageElement;
  const scene = { kind: 'scene', image: image(6144, 3072) } as const;
  const long = {
    ...poster,
    heading: '宝'.repeat(40),
    message: '案'.repeat(60),
    url: `https://example.com/${'a'.repeat(280)}`,
  };

  it('360 度の背景は、正面の 120 度を紙の左右いっぱいに、ゆがめずに描く', () => {
    const { images, texts, rects } = stubCanvas();
    expect(createPoster(poster, scene)).toBe('data:image/png;base64,AA');
    const [drawn] = images();
    expect(images()).toHaveLength(1);
    expect(drawn?.image).toBe(scene.image);
    const [sx = 0, sy = 0, sw = 0, sh = 0] = drawn?.from ?? [];
    const [x, y, w = 0, h = 0] = drawn?.to ?? [];
    expect([sx, sw]).toEqual([2048, 2048]);
    expect(sy + sh / 2).toBeCloseTo(1536);
    expect(sw / sh).toBeCloseTo(w / h);
    expect([x, y, w, h]).toEqual([0, 820, 2480, 1660]);
    expect(rects()[1]).toEqual({ kind: 'rect', fill: '#e52e2e', box: [0, 0, 2480, 560] });
    const lines = texts().map((c) => c.text);
    expect(lines.slice(0, 2)).toEqual(['みんなの宝探し', 'アプリ不要']);
    expect(lines.slice(2, -1).join('').replaceAll(' ', '')).toBe(
      'スマホのカメラでQRコードを読み取ってください',
    );
    expect(lines.at(-1)).toBe('https://example.com/ar/');
  });

  it('案内の文が空なら、帯のすぐ下から絵を始める', () => {
    const { images } = stubCanvas();
    createPoster({ ...poster, message: '' }, scene);
    expect(images()[0]?.to).toEqual([0, 560, 2480, 1920]);
  });

  it('横に長すぎる 360 度画像は、上下に白を残さず、画像の高さいっぱいを切り出す', () => {
    const { images } = stubCanvas();
    createPoster({ ...poster, message: '' }, { kind: 'scene', image: image(8192, 1700) });
    const [sx = 0, sy, sw = 0, sh = 0] = images()[0]?.from ?? [];
    expect([sy, sh]).toEqual([0, 1700]);
    expect(sw / sh).toBeCloseTo(2480 / 1920);
    expect(sx + sw / 2).toBeCloseTo(4096);
  });

  it.each([
    ['縦長', 900, 1200],
    ['横長', 4096, 1024],
    ['小さい正方形', 640, 640],
  ])('かざす画像（%s）は、全体を余白の内側に、ゆがめずにいちばん大きく描く', (_, width, height) => {
    for (const message of ['', 'アプリ不要']) {
      const { images } = stubCanvas();
      createPoster({ ...poster, message }, { kind: 'target', image: image(width, height) });
      const [drawn] = images();
      expect(drawn?.from).toEqual([0, 0, width, height]);
      const [x = 0, y = 0, w = 0, h = 0] = drawn?.to ?? [];
      expect(w / h).toBeCloseTo(width / height);
      expect(x + w / 2).toBeCloseTo(1240);
      expect(x).toBeGreaterThanOrEqual(200);
      const top = message === '' ? 640 : 840;
      expect(y).toBeGreaterThanOrEqual(top);
      expect(y + h).toBeLessThanOrEqual(2460);
      expect(Math.abs(w - 2080) < 0.01 || Math.abs(h - (2460 - top)) < 0.01).toBe(true);
      vi.restoreAllMocks();
    }
  });

  it('かざす画像のときは、読み取ってからかざす順番を書く', () => {
    const { texts } = stubCanvas();
    createPoster(poster, { kind: 'target', image: image(900, 1200) });
    expect(
      texts()
        .slice(2, -1)
        .map((c) => c.text)
        .join('')
        .replaceAll(' ', ''),
    ).toBe('①QRコードをカメラで読み取る②開いたら、上の絵にかざす');
  });

  it.each(['scene', 'target'] as const)(
    '上限の長さでも、文字は全部残り、帯・絵・QR コード・ほかの文字と重ならない（%s）',
    (kind) => {
      const { texts, rects, images } = stubCanvas();
      createPoster(long, { kind, image: image(1200, 1600) });
      const lines = texts().map((c) => {
        const size = fontSize(c.font);
        const width = square(c.text, size);
        return {
          text: c.text,
          left: c.x - width / 2,
          right: c.x + width / 2,
          top: c.y - size / 2,
          bottom: c.y + size / 2,
        };
      });
      const joined = lines.map((c) => c.text).join('');
      expect(joined.startsWith(long.heading + long.message)).toBe(true);
      expect(joined.endsWith(long.url)).toBe(true);
      lines.slice(1).forEach((line, i) => {
        expect(line.top).toBeGreaterThanOrEqual(lines[i]?.bottom ?? 0);
      });
      const heading = lines.filter((c) => c.text.startsWith('宝'));
      expect(heading.at(-1)?.bottom).toBeLessThan(560);
      const message = lines.filter((c) => c.text.startsWith('案'));
      expect(message[0]?.top).toBeGreaterThan(560);
      const [, y = 0, , h = 0] = images()[0]?.to ?? [];
      expect(message.at(-1)?.bottom).toBeLessThan(y);

      const qr = rects().slice(2);
      const cell = qr[0]?.box[2] ?? 0;
      // 300 dpi で 0.7 mm 以上
      expect(cell).toBeGreaterThanOrEqual(9);
      const lefts = qr.map((c) => c.box[0] ?? 0);
      const tops = qr.map((c) => c.box[1] ?? 0);
      expect(Math.min(...tops) - cell * 4).toBeGreaterThanOrEqual(y + h);
      expect(Math.max(...tops) + cell * 5).toBeLessThan(3400);
      for (const line of lines.slice(heading.length + message.length)) {
        expect(line.top).toBeGreaterThan(y + h);
        expect(line.left).toBeGreaterThan(Math.max(...lefts) + cell * 5);
        expect(line.right).toBeLessThanOrEqual(2280);
        expect(line.bottom).toBeLessThan(3400);
      }
    },
  );
});

describe('loadPicture', () => {
  it('画像を読み終えてから渡す', async () => {
    const decode = vi.fn().mockResolvedValue(undefined);
    HTMLImageElement.prototype.decode = decode;
    const image = await loadPicture('/ar/p1/image-1.jpg');
    expect(image.getAttribute('src')).toBe('/ar/p1/image-1.jpg');
    expect(decode).toHaveBeenCalledOnce();
  });

  it('読めなければ失敗を伝える', async () => {
    HTMLImageElement.prototype.decode = vi.fn().mockRejectedValue(new Error('404'));
    await expect(loadPicture('/ar/p1/image-1.jpg')).rejects.toThrow('404');
  });

  it('応答が止まったら、15 秒で読み込みをやめて失敗を伝える', async () => {
    vi.useFakeTimers();
    HTMLImageElement.prototype.decode = vi.fn().mockReturnValue(new Promise(() => {}));
    const src = vi.spyOn(HTMLImageElement.prototype, 'src', 'set');
    const result = vi.fn();
    loadPicture('/ar/p1/image-1.jpg').catch(result);
    await vi.advanceTimersByTimeAsync(14_999);
    expect(result).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(result).toHaveBeenCalledExactlyOnceWith(new Error('絵の読み込みが時間切れです'));
    expect(src).toHaveBeenLastCalledWith('');
    vi.useRealTimers();
  });
});
