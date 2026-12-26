import QRCode from 'qrcode';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { stubCanvas } from '../../../test/canvas';
import { createCards } from './printCards';
import { createPop } from './printPop';
import { createPoster, type LoadedPicture, type Poster } from './printPoster';
import { createPrintQr } from './printQr';
import { coloredGround, logoHole, type QrLogo } from './qrLogo';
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

/** 誤り訂正 H の、型番ごとの [まとまりの数, まとまり 1 つの訂正用の語の数]（QR コードの規格の表） */
const H_BLOCKS: Record<number, [number, number]> = {
  6: [4, 28],
  7: [5, 26],
  8: [6, 26],
  9: [8, 24],
  10: [8, 28],
  11: [11, 24],
  12: [11, 28],
  13: [16, 22],
  14: [16, 24],
  15: [18, 24],
  16: [16, 30],
  17: [19, 28],
  18: [21, 28],
  19: [25, 26],
};

/** 8 マスで 1 つの語が並ぶ順に、マスの番号を返す（右下から 2 列ずつ、上下に折り返す） */
function cellOrder({ size, reservedBit }: QRCode.BitMatrix): number[] {
  const order: number[] = [];
  let up = true;
  for (let right = size - 1; right > 0; right -= 2) {
    // 左の縦の目盛りの列は飛ばす
    if (right === 6) right -= 1;
    for (let step = 0; step < size; step += 1) {
      const row = up ? size - 1 - step : step;
      for (const column of [right, right - 1]) {
        const cell = row * size + column;
        if (!reservedBit[cell]) order.push(cell);
      }
    }
    up = !up;
  }
  return order;
}

/** 覆った所にかかる語の数を、いちばん多いまとまりで数え、直せる数に対する割合にする */
function worstLoss(version: number, { width, height }: ReturnType<typeof logoHole>): number {
  const { modules } = QRCode.create('https://example.com/', { errorCorrectionLevel: 'H', version });
  const { size } = modules;
  const [blocks, spare] = H_BLOCKS[version] ?? [0, 0];
  const order = cellOrder(modules);
  const words = Math.floor(order.length / 8);
  const dataWords = words - blocks * spare;
  const short = Math.floor(dataWords / blocks);
  const longBlocks = dataWords % blocks;
  // 語は、まとまりから 1 つずつ順に取り出して並ぶ。長いまとまりの最後の 1 語だけは、データの終わりに並ぶ
  const blockOf = (word: number) => {
    if (word < short * blocks) return word % blocks;
    if (word < dataWords) return blocks - longBlocks + (word - short * blocks);
    return (word - dataWords) % blocks;
  };
  const lost = Array.from({ length: blocks }, () => new Set<number>());
  order.slice(0, words * 8).forEach((cell, i) => {
    const across = Math.abs((cell % size) - (size - 1) / 2) <= width / 2;
    const down = Math.abs(Math.floor(cell / size) - (size - 1) / 2) <= height / 2;
    const word = Math.floor(i / 8);
    if (across && down) lost[blockOf(word)]?.add(word);
  });
  return Math.max(...lost.map((set) => set.size)) / (spare / 2);
}

describe('logoHole', () => {
  const versions = Object.keys(H_BLOCKS).map(Number);
  const aspects = [0.01, 0.25, 1 / 3, 0.5, 0.7, 1, 1.4, 2, 3, 4, 10, 100];

  it.each(aspects)('縦横の比 %s でも、覆うのは面積の 8% 以下で、奇数のマスにする', (aspect) => {
    for (const version of versions) {
      const size = 17 + version * 4;
      const { width, height } = logoHole(size, aspect);
      expect((width * height) / size ** 2).toBeLessThanOrEqual(0.08);
      expect([width % 2, height % 2]).toEqual([1, 1]);
      // 角の印は端から 8 マス。端から 7 マス目には、マスの位置を知らせる列がある
      expect((size - Math.max(width, height)) / 2).toBeGreaterThanOrEqual(8);
    }
  });

  it.each(versions)(
    '型番 %s のどのまとまりでも、直せる量の 3 分の 1 以上を、汚れや反射の分に残す',
    (version) => {
      // 余裕の足りない穴は、縦横の比の狭い範囲だけに出ることがある。取り得る穴をすべて調べる
      const holes = new Map(
        Array.from({ length: 401 }, (_, i) => {
          const hole = logoHole(17 + version * 4, 1.02 ** (i - 200));
          return [`${hole.width}x${hole.height}`, hole] as const;
        }),
      );
      expect(holes.size).toBeGreaterThan(5);
      const losses = [...holes.values()].map((hole) => worstLoss(version, hole));
      expect(Math.min(...losses)).toBeGreaterThan(0);
      expect(Math.max(...losses)).toBeLessThanOrEqual(2 / 3);
    },
  );

  it('横長のロゴには横長の、縦長のロゴには縦長の場所を空ける', () => {
    expect(logoHole(41, 1)).toEqual({ width: 9, height: 9 });
    expect(logoHole(41, 4)).toEqual({ width: 13, height: 5 });
    expect(logoHole(41, 0.25)).toEqual({ width: 5, height: 13 });
  });
});

describe('coloredGround', () => {
  it('開始ボタンの色にする。白に近ければ、濃い灰色にする', () => {
    expect(coloredGround('#e52e2e')).toBe('#e52e2e');
    // 明るさは白に近いが、色が付いて見える
    expect(coloredGround('#ffe600')).toBe('#ffe600');
    expect(coloredGround('#00ffff')).toBe('#00ffff');
    expect(coloredGround('#ffffff')).toBe('#333333');
    expect(coloredGround('#c0c0c0')).toBe('#333333');
    expect(coloredGround('#bfc0c0')).toBe('#bfc0c0');
  });
});

/** 誤り訂正 H の QR コードから、真ん中の hole を除いたマスの並び */
function expectedCells(url: string, aspect: number) {
  // 短い URL でも、型番 6（1 辺 41 マス）より小さくしない
  const auto = QRCode.create(url, { errorCorrectionLevel: 'H' }).version;
  const version = Math.max(auto, 6);
  const { size, data } = QRCode.create(url, { errorCorrectionLevel: 'H', version }).modules;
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

  // size は、QR コードと余白が収まる幅（px）
  it.each<[string, number, number, (paper: Poster) => unknown]>([
    ['ポスター', 1, 1300, (paper) => createPoster(paper)],
    ['絵の入ったポスター', 1, 800, (paper) => createPoster(paper, picture)],
    ['配るカード', 10, 400, createCards],
    ['卓上 POP', 2, 800, createPop],
    ['SNS の画像', 1, 370, (paper) => createSnsPost(paper, null)],
    ['絵の入った SNS の画像', 1, 370, (paper) => createSnsPost(paper, picture)],
    ['ストーリーズの画像', 1, 370, (paper) => createSnsStory(paper, null)],
    ['絵の入ったストーリーズの画像', 1, 370, (paper) => createSnsStory(paper, picture)],
    ['横長の画面の画像', 1, 620, (paper) => createWideScreen(paper, null)],
    ['絵の入った横長の画面の画像', 1, 620, (paper) => createWideScreen(paper, picture)],
  ])('%s の QR コードのすべて（%s 個）の真ん中を空けて、ロゴを入れる', (_, count, size, create) => {
    const logo = logoOf(100, 100);
    const { images, rects } = stubCanvas();
    create({ ...poster, qrLogo: logo });
    const logos = images().filter(({ image }) => image === logo.image);
    expect(logos).toHaveLength(count);
    for (const { to } of logos) {
      const [x = 0, y = 0, w = 0, h = 0] = to;
      const [centerX, centerY] = [x + w / 2, y + h / 2];
      const cells = rects()
        .filter(({ fill }) => fill === '#000000')
        .map(({ box: [left = 0, top = 0, side = 0] }) => ({ left, top, side }))
        .filter(
          ({ left, top }) =>
            Math.abs(left - centerX) < size / 2 && Math.abs(top - centerY) < size / 2,
        );
      const side = cells[0]?.side ?? 0;
      const lefts = cells.map(({ left }) => left);
      const tops = cells.map(({ top }) => top);
      expect((Math.min(...lefts) + Math.max(...lefts) + side) / 2).toBeCloseTo(centerX, 5);
      expect((Math.min(...tops) + Math.max(...tops) + side) / 2).toBeCloseTo(centerY, 5);
      const under = cells.filter(
        ({ left, top }) => left < x + w && left + side > x && top < y + h && top + side > y,
      );
      expect(under).toEqual([]);
    }
  });

  it('卓上 POP の裏の面では、ロゴも逆さに描く', () => {
    const { images } = stubCanvas();
    createPop({ ...poster, qrLogo: logoOf(100, 100) });
    const [back, front] = [...images()].sort((a, b) => (a.to[1] ?? 0) - (b.to[1] ?? 0));
    expect([back?.turned, front?.turned]).toEqual([true, false]);
  });

  it('ロゴを渡さなければ、絵を描かない', () => {
    const { images } = stubCanvas();
    createPoster({ ...poster, qrLogo: null });
    createCards(poster);
    expect(images()).toEqual([]);
  });
});
