import QRCode from 'qrcode';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { stubCanvas } from '../../../test/canvas';
import { createCards } from './printCards';
import { createPop } from './printPop';
import { createPoster, type LoadedPicture, type Poster } from './printPoster';
import { createPrintQr, loadQrLogo } from './printQr';
import { logoGround, logoHole, type QrLogo } from './qrLogo';
import { createSnsPost } from './snsPost';
import { createSnsStory } from './snsStory';
import { createWideScreen } from './wideScreen';

const URL = 'https://example.com/ar/';
const LONG_URL = `https://example.com/${'a'.repeat(280)}`;
const sized = (width: number, height: number) =>
  Object.defineProperties(new Image(), {
    width: { value: width },
    height: { value: height },
  }) as HTMLImageElement;
const logoOf = (width: number, height: number, ground = '#ffffff'): QrLogo => ({
  file: 'image-1.png',
  image: sized(width, height),
  ground,
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('logoHole', () => {
  const sizes = Array.from({ length: 24 }, (_, i) => 25 + i * 4);
  const aspects = [0.01, 0.25, 0.5, 1, 2, 4, 10, 100];

  it.each(aspects)(
    '縦横の比 %s でも、覆うのは面積の 8% 以下の奇数のマスで、3 つの印とその列に重ならない',
    (aspect) => {
      for (const size of sizes) {
        const { width, height } = logoHole(size, aspect);
        expect((width * height) / size ** 2).toBeLessThanOrEqual(0.08);
        expect([width % 2, height % 2]).toEqual([1, 1]);
        // 角の印は端から 8 マス。端から 7 マス目には、マスの位置を知らせる列がある
        expect((size - Math.max(width, height)) / 2).toBeGreaterThanOrEqual(7);
      }
    },
  );

  it('横長のロゴには横長の、縦長のロゴには縦長の場所を空ける', () => {
    expect(logoHole(33, 1)).toEqual({ width: 7, height: 7 });
    expect(logoHole(33, 4)).toEqual({ width: 13, height: 5 });
    expect(logoHole(33, 0.25)).toEqual({ width: 5, height: 13 });
  });
});

describe('logoGround', () => {
  const CLEAR = [0, 0, 0, 0];
  const WHITE = [255, 255, 255, 255];
  /** 1 万個の画素。parts は [色, 個数] の並びで、残りは rest */
  const pixels = (rest: number[], ...parts: [number[], number][]) => {
    const all = parts.flatMap(([color, count]) => Array.from({ length: count }, () => color));
    while (all.length < 10_000) all.push(rest);
    return new Uint8ClampedArray(all.flat());
  };

  it.each([
    ['黒', [0, 0, 0, 255]],
    ['黄', [255, 230, 0, 255]],
    ['水色', [0, 255, 255, 255]],
    ['濃い青', [0, 0, 204, 255]],
  ])('%s のロゴは、余白がどれだけ広くても、白の上に載せる', (_, color) => {
    expect(logoGround(pixels(CLEAR, [color, 30]), '#e52e2e')).toBe('#ffffff');
    // 白い背景に細い文字
    expect(logoGround(pixels(WHITE, [color, 30]), '#e52e2e')).toBe('#ffffff');
  });

  it('角の丸い白い板に、細い黒い文字のロゴは、白の上に載せる', () => {
    const rounded = pixels(WHITE, [CLEAR, 400], [[0, 0, 0, 255], 10]);
    expect(logoGround(rounded, '#e52e2e')).toBe('#ffffff');
  });

  it('透けた背景の白いロゴは、赤い点が付いていても、開始ボタンの色の上に載せる', () => {
    expect(logoGround(pixels(CLEAR, [WHITE, 1000]), '#e52e2e')).toBe('#e52e2e');
    const dotted = pixels(CLEAR, [WHITE, 1000], [[230, 0, 0, 255], 50]);
    expect(logoGround(dotted, '#ffe600')).toBe('#ffe600');
  });

  it('白い板から文字を抜いたロゴ・薄い灰色だけのロゴも、開始ボタンの色の上に載せる', () => {
    expect(logoGround(pixels(WHITE, [CLEAR, 2000]), '#e52e2e')).toBe('#e52e2e');
    expect(logoGround(pixels(CLEAR, [[240, 240, 240, 255], 1000]), '#e52e2e')).toBe('#e52e2e');
  });

  it('見分けられる所が、透けない所の 2 割からは白の上に載せる', () => {
    const black = [0, 0, 0, 255];
    expect(logoGround(pixels(CLEAR, [WHITE, 800], [black, 200]), '#e52e2e')).toBe('#ffffff');
    expect(logoGround(pixels(CLEAR, [WHITE, 801], [black, 199]), '#e52e2e')).toBe('#e52e2e');
  });

  it('何も写っていない画像は、白のままにする', () => {
    expect(logoGround(pixels(CLEAR), '#e52e2e')).toBe('#ffffff');
  });

  it('開始ボタンの色も白に近ければ、濃い灰色の上に載せる', () => {
    const white = pixels(CLEAR, [WHITE, 1000]);
    expect(logoGround(white, '#ffffff')).toBe('#333333');
    expect(logoGround(white, '#c0c0c0')).toBe('#333333');
    expect(logoGround(white, '#bfc0c0')).toBe('#bfc0c0');
  });
});

describe('loadQrLogo', () => {
  it('書き出したページのロゴを読み、画素の色で、下に敷く色を決める', async () => {
    HTMLImageElement.prototype.decode = vi.fn().mockResolvedValue(undefined);
    const { g, images } = stubCanvas();
    const getImageData = vi.fn(() => ({ data: new Uint8ClampedArray(256 * 256 * 4).fill(255) }));
    Object.assign(g, { getImageData });
    const logo = await loadQrLogo('p1', 'image-1.png', '#e52e2e');
    expect(logo).toMatchObject({ file: 'image-1.png', ground: '#e52e2e' });
    expect(logo.image.getAttribute('src')).toBe('/ar/p1/image-1.png');
    expect(images()[0]?.image).toBe(logo.image);
    expect(getImageData).toHaveBeenCalledExactlyOnceWith(0, 0, 256, 256);
  });

  it('読めない・キャンバスを使えないときは失敗を伝える', async () => {
    HTMLImageElement.prototype.decode = vi.fn().mockRejectedValue(new Error('404'));
    await expect(loadQrLogo('p1', 'image-1.png', '#e52e2e')).rejects.toThrow('404');
    HTMLImageElement.prototype.decode = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    await expect(loadQrLogo('p1', 'image-1.png', '#e52e2e')).rejects.toThrow(
      'キャンバスを使えません',
    );
  });
});

/** 誤り訂正 H の QR コードから、真ん中の hole を除いたマスの並び */
function expectedCells(url: string, aspect: number) {
  const { size, data } = QRCode.create(url, { errorCorrectionLevel: 'H' }).modules;
  const hole = logoHole(size, aspect);
  const x = (size - hole.width) / 2;
  const y = (size - hole.height) / 2;
  const cells = [...data].map((dark, i) => {
    const column = i % size;
    const row = Math.floor(i / size);
    const covered = column >= x && column < x + hole.width && row >= y && row < y + hole.height;
    return covered ? 0 : Number(dark);
  });
  return { size, cells, hole: { ...hole, x, y } };
}

describe('createPrintQr（ロゴ入り）', () => {
  it.each([
    ['正方形', 100, 100, URL],
    ['横長', 400, 100, URL],
    ['縦長', 100, 200, URL],
    ['300 文字の URL', 100, 100, LONG_URL],
  ])('%s のロゴを、真ん中に空けた所へ、比を変えずに入れる', async (_, width, height, url) => {
    const { getContext, rects, images } = stubCanvas();
    const logo = logoOf(width, height);
    const { png, svg } = await createPrintQr(url, logo);
    expect(png).toBe('data:image/png;base64,AA');

    const { size, cells, hole } = expectedCells(url, width / height);
    const canvas = getContext.mock.contexts[0] as HTMLCanvasElement;
    const scale = canvas.width / (size + 8);
    expect(Number.isInteger(scale)).toBe(true);
    expect(canvas.width).toBeGreaterThanOrEqual(1200);
    const drawn = new Uint8Array(size * size);
    for (const { fill, box } of rects()) {
      if (fill !== '#000000') continue;
      const [x = 0, y = 0, w, h] = box;
      expect([w, h]).toEqual([scale, scale]);
      drawn[(y / scale - 4) * size + x / scale - 4] = 1;
    }
    expect([...drawn]).toEqual(cells);

    const [inPng, inSvg] = images();
    expect(inPng).toMatchObject({ image: logo.image, from: [0, 0, width, height] });
    const [x = 0, y = 0, w = 0, h = 0] = inPng?.to ?? [];
    expect(w / h).toBeCloseTo(width / height, 5);
    expect(x + w / 2).toBeCloseTo(canvas.width / 2, 5);
    expect(y + h / 2).toBeCloseTo(canvas.width / 2, 5);
    // まわりに半マス以上の白い間を空ける
    expect(w).toBeLessThanOrEqual((hole.width - 1) * scale + 1e-6);
    expect(h).toBeLessThanOrEqual((hole.height - 1) * scale + 1e-6);

    const markup = decodeURIComponent(svg.slice(svg.indexOf(',') + 1));
    expect(markup).toContain(
      `x="${hole.x + 4}" y="${hole.y + 4}" width="${hole.width}" height="${hole.height}" xlink:href="data:image/png;base64,AA"/></svg>`,
    );
    const path = markup.slice(markup.indexOf('fill="#000000"'));
    const dark = new Uint8Array(size * size);
    for (const [, left, top, run] of path.matchAll(/M(\d+) (\d+)h(\d+)v1/g)) {
      const start = (Number(top) - 4) * size + Number(left) - 4;
      dark.fill(1, start, start + Number(run));
    }
    expect([...dark]).toEqual(cells);
    const [sx = 0, sy = 0, sw = 0, sh = 0] = inSvg?.to ?? [];
    expect([sx + sw / 2, sy + sh / 2]).toEqual([hole.width * 30, hole.height * 30]);
  });

  it('地に色を敷くときは、まわりに白を残し、ロゴを地の内側に入れる', async () => {
    const { rects, images } = stubCanvas();
    await createPrintQr(URL, logoOf(100, 100, '#e52e2e'));
    const plate = rects().find((rect) => rect.fill === '#e52e2e')?.box ?? [];
    const plateIndex = rects().findIndex((rect) => rect.fill === '#e52e2e');
    const white = rects()[plateIndex - 1];
    expect(white?.fill).toBe('#ffffff');
    const [wx = 0, , ww = 0] = white?.box ?? [];
    const [px = 0, , pw = 0] = plate;
    const [ix = 0, , iw = 0] = images()[0]?.to ?? [];
    expect(px).toBeGreaterThan(wx);
    expect(px + pw).toBeLessThan(wx + ww);
    expect(ix).toBeGreaterThan(px);
    expect(ix + iw).toBeLessThan(px + pw);
  });
});

describe('ポスターなどの QR コード（qr-logo.md の R3）', () => {
  const poster: Poster = {
    heading: '宝探し',
    message: 'アプリ不要',
    url: URL,
    color: '#e52e2e',
    textColor: '#fffbe6',
  };
  const picture: LoadedPicture = { kind: 'target', image: sized(300, 400) };

  it.each<[string, number, (paper: Poster) => unknown]>([
    ['ポスター', 1, (paper) => createPoster(paper)],
    ['絵の入ったポスター', 1, (paper) => createPoster(paper, picture)],
    ['配るカード', 10, createCards],
    ['卓上 POP', 2, createPop],
    ['SNS の画像', 1, (paper) => createSnsPost(paper, null)],
    ['ストーリーズの画像', 1, (paper) => createSnsStory(paper, null)],
    ['横長の画面の画像', 1, (paper) => createWideScreen(paper, null)],
  ])('%s の QR コードのすべて（%s 個）に、ロゴを入れる', (_, count, create) => {
    const logo = logoOf(100, 100);
    const { images } = stubCanvas();
    create({ ...poster, qrLogo: logo });
    expect(images().filter(({ image }) => image === logo.image)).toHaveLength(count);
    create({ ...poster, qrLogo: null });
    expect(images().filter(({ image }) => image === logo.image)).toHaveLength(count);
  });
});
