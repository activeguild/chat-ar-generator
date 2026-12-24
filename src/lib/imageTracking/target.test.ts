import { deflateSync } from 'node:zlib';
import { encode as encodeJpeg } from 'jpeg-js';
import { PNG } from 'pngjs';
import { describe, expect, it, vi } from 'vitest';
import { interlacedPng, PNG_END, PNG_SIGNATURE, pngChunk, pngHeader } from '../../../test/pngFile';
import {
  countFeatures,
  fitsTarget,
  guideFile,
  LOW_DETAIL_FEATURES,
  luminanceFile,
  makeTarget,
  TARGET_JSON,
  targetCrop,
  targetJson,
} from './target';

type Paint = (x: number, y: number) => [number, number, number, number];

function rgba(width: number, height: number, paint: Paint): Buffer {
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data.set(paint(x, y), (y * width + x) * 4);
  }
  return data;
}

function png(width: number, height: number, paint: Paint): Buffer {
  const image = new PNG({ width, height });
  image.data = rgba(width, height, paint);
  return PNG.sync.write(image);
}

function jpeg(width: number, height: number, paint: Paint): Buffer {
  return encodeJpeg({ width, height, data: rgba(width, height, paint) }, 95).data;
}

/** JPEG の先頭に、Orientation だけを持つ EXIF の APP1 を入れる */
function withOrientation(data: Buffer, orientation: number): Buffer {
  const tiff = Buffer.alloc(26);
  tiff.write('MM', 0, 'ascii');
  tiff.writeUInt16BE(42, 2);
  tiff.writeUInt32BE(8, 4);
  tiff.writeUInt16BE(1, 8);
  tiff.writeUInt16BE(0x0112, 10);
  tiff.writeUInt16BE(3, 12);
  tiff.writeUInt32BE(1, 14);
  tiff.writeUInt16BE(orientation, 18);
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const head = Buffer.from([0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([data.subarray(0, 2), head, body, data.subarray(2)]);
}

const white: Paint = () => [255, 255, 255, 255];
// 白地に 6 画素の黒い四角を 16 画素おきに並べる（四角の角が特徴点になる）
const squares: Paint = (x, y) => (x % 16 < 6 && y % 16 < 6 ? [0, 0, 0, 255] : [255, 255, 255, 255]);

const decode = (data: Buffer) => PNG.sync.read(data);

describe('fitsTarget', () => {
  it('短辺 480 画素以上・長辺 640〜4096 画素だけを通す（境界の両側）', () => {
    expect(fitsTarget(480, 640)).toBe(true);
    expect(fitsTarget(640, 480)).toBe(true);
    expect(fitsTarget(4096, 4096)).toBe(true);
    expect(fitsTarget(479, 640)).toBe(false);
    expect(fitsTarget(480, 639)).toBe(false);
    expect(fitsTarget(600, 600)).toBe(false);
    expect(fitsTarget(640, 640)).toBe(true);
    expect(fitsTarget(4097, 3000)).toBe(false);
  });
});

describe('targetCrop', () => {
  it('縦長は中央のできるだけ大きい 3:4 を切り出す（image-target-cli の既定と同じ）', () => {
    expect(targetCrop(2480, 3508)).toEqual({
      left: 0,
      top: 101,
      width: 2480,
      height: 3307,
      isRotated: false,
      originalWidth: 2480,
      originalHeight: 3508,
    });
    expect(targetCrop(1000, 1000)).toEqual({
      left: 125,
      top: 0,
      width: 750,
      height: 1000,
      isRotated: false,
      originalWidth: 1000,
      originalHeight: 1000,
    });
  });

  it('横長は 90 度回して 3:4 として切り出す（回した後の大きさで表す）', () => {
    expect(targetCrop(4000, 3000)).toEqual({
      left: 0,
      top: 0,
      width: 3000,
      height: 4000,
      isRotated: true,
      originalWidth: 3000,
      originalHeight: 4000,
    });
  });
});

describe('targetJson', () => {
  it('エンジンが読む認識用のデータ（imagePath は生成ページからの相対）', () => {
    const crop = targetCrop(480, 640);
    expect(targetJson('image-2.png', crop)).toEqual({
      imagePath: 'image-2-target.png',
      name: 'target',
      type: 'PLANAR',
      properties: crop,
      resources: {
        croppedImage: 'image-2-target.png',
        thumbnailImage: 'image-2-guide.png',
        luminanceImage: 'image-2-target.png',
      },
      userMetadataIsJson: true,
      loadAutomatically: false,
      created: 0,
      updated: 0,
    });
    expect(TARGET_JSON).toBe('target.json');
    expect(luminanceFile('image-10.jpg')).toBe('image-10-target.png');
    expect(guideFile('image-10.jpg')).toBe('image-10-guide.png');
  });
});

describe('countFeatures', () => {
  it('無地は 0、角の多い模様は基準を大きく超える', () => {
    const blank = new Uint8Array(480 * 640).fill(200);
    expect(countFeatures(blank, 480, 640)).toBe(0);
    const pattern = new Uint8Array(480 * 640);
    for (let y = 0; y < 640; y++) {
      for (let x = 0; x < 480; x++) pattern[y * 480 + x] = x % 16 < 6 && y % 16 < 6 ? 0 : 255;
    }
    expect(countFeatures(pattern, 480, 640)).toBeGreaterThan(LOW_DETAIL_FEATURES * 5);
  });

  it('暗い角（周りより暗い点）も明るい角も数える', () => {
    const dark = new Uint8Array(32 * 32).fill(255);
    const bright = new Uint8Array(32 * 32).fill(0);
    for (let y = 10; y < 32; y++) {
      for (let x = 10; x < 32; x++) {
        dark[y * 32 + x] = 0;
        bright[y * 32 + x] = 255;
      }
    }
    expect(countFeatures(dark, 32, 32)).toBeGreaterThan(0);
    expect(countFeatures(bright, 32, 32)).toBeGreaterThan(0);
  });
});

describe('makeTarget', () => {
  it('PNG から 480×640 の白黒画像・案内の縮小画像・特徴点の数を作る', () => {
    const made = makeTarget(png(600, 800, squares));
    expect(made).not.toBeNull();
    const luminance = decode(made?.luminance as Buffer);
    expect([luminance.width, luminance.height]).toEqual([480, 640]);
    // 白黒（R・G・B が同じ）
    const p = luminance.data;
    expect(p[0]).toBe(p[1]);
    expect(p[1]).toBe(p[2]);
    const guide = decode(made?.guide as Buffer);
    expect([guide.width, guide.height]).toEqual([384, 512]);
    expect(made?.features).toBeGreaterThan(LOW_DETAIL_FEATURES);
    expect(made?.crop).toEqual(targetCrop(600, 800));
  });

  it('無地の JPEG は特徴点が基準より少ない', () => {
    const made = makeTarget(jpeg(480, 640, white));
    expect(made?.features).toBeLessThan(LOW_DETAIL_FEATURES);
    const guide = decode(made?.guide as Buffer);
    // 案内の画像は長辺 512 画素に縮める
    expect([guide.width, guide.height]).toEqual([384, 512]);
  });

  it('横長は 90 度右に回してから白黒にする（元の左半分が白黒画像の上半分になる）', () => {
    const halves: Paint = (x) => (x < 400 ? [0, 0, 0, 255] : [255, 255, 255, 255]);
    const made = makeTarget(png(800, 600, halves));
    const luminance = decode(made?.luminance as Buffer);
    const at = (x: number, y: number) => luminance.data[(y * 480 + x) * 4];
    expect(at(240, 100)).toBe(0);
    expect(at(240, 540)).toBe(255);
    const guide = decode(made?.guide as Buffer);
    // 案内の画像は回さない（体験する人が見る向きのまま）
    expect([guide.width, guide.height]).toEqual([512, 384]);
  });

  // 縦長 480×640 を見たときに、どの 4 分の 1 が黒いか（EXIF の向きを当てた後）
  const darkQuarters = (luminance: Buffer) => {
    const image = decode(luminance);
    const at = (x: number, y: number) => image.data[(y * 480 + x) * 4] as number;
    const quarters = { tl: at(120, 160), tr: at(360, 160), bl: at(120, 480), br: at(360, 480) };
    return Object.entries(quarters)
      .filter(([, v]) => v < 40)
      .map(([k]) => k);
  };
  const SIDES = {
    top: ['tl', 'tr'],
    bottom: ['bl', 'br'],
    left: ['tl', 'bl'],
    right: ['tr', 'br'],
  };
  const leftDark: Paint = (x) => (x < 240 ? [0, 0, 0, 255] : [255, 255, 255, 255]);
  const landscapeLeftDark: Paint = (x) => (x < 320 ? [0, 0, 0, 255] : [255, 255, 255, 255]);
  const topDark: Paint = (_x, y) => (y < 320 ? [0, 0, 0, 255] : [255, 255, 255, 255]);

  it.each([
    // [向き, 保存された画素の大きさ, 塗り方, 見たときの黒い側]
    [6, 640, 480, landscapeLeftDark, 'top'],
    [8, 640, 480, landscapeLeftDark, 'bottom'],
    [5, 640, 480, landscapeLeftDark, 'top'],
    [7, 640, 480, landscapeLeftDark, 'bottom'],
    [3, 480, 640, topDark, 'bottom'],
    [4, 480, 640, topDark, 'bottom'],
    [2, 480, 640, leftDark, 'right'],
    [1, 480, 640, leftDark, 'left'],
  ] as const)(
    'JPEG の EXIF の向き %i を当ててから作る（スマホの写真は画素を横向きに保存する）',
    (orientation, w, h, paint, side) => {
      const made = makeTarget(withOrientation(jpeg(w, h, paint), orientation));
      expect(made?.crop.isRotated).toBe(false);
      expect([made?.width, made?.height]).toEqual([480, 640]);
      expect(darkQuarters(made?.luminance as Buffer)).toEqual(SIDES[side]);
      const guide = decode(made?.guide as Buffer);
      expect([guide.width, guide.height]).toEqual([384, 512]);
    },
  );

  it('透明な部分は白として扱う（印刷物の地の色）', () => {
    const made = makeTarget(png(480, 640, () => [0, 0, 0, 0]));
    expect(decode(made?.luminance as Buffer).data[0]).toBe(255);
  });

  it('画像として読めなければ null', () => {
    expect(makeTarget(Buffer.from('not an image'))).toBeNull();
    const head = png(480, 640, white).subarray(0, 40);
    expect(makeTarget(head)).toBeNull();
  });

  it('インターレースの PNG も、同じ絵の普通の PNG と同じデータになる', () => {
    const paint: Paint = (x, y) =>
      (Math.floor(x / 40) + Math.floor(y / 40)) % 2 === 0 ? [20, 33, 61, 255] : [252, 163, 17, 255];
    // 7 回の走査（始まりの x・y と、間隔）の順に、フィルターなしの行を並べる
    const passes = [
      [0, 0, 8, 8],
      [4, 0, 8, 8],
      [0, 4, 4, 8],
      [2, 0, 4, 4],
      [0, 2, 2, 4],
      [1, 0, 2, 2],
      [0, 1, 1, 2],
    ] as const;
    const rows: number[][] = [];
    for (const [left, top, dx, dy] of passes) {
      for (let y = top; y < 640; y += dy) {
        const row = [0];
        for (let x = left; x < 480; x += dx) row.push(...paint(x, y));
        rows.push(row);
      }
    }
    const made = makeTarget(
      interlacedPng(480, 640, Buffer.concat(rows.map((r) => Buffer.from(r)))),
    );
    const plain = makeTarget(png(480, 640, paint));
    expect(made).not.toBeNull();
    expect(made?.features).toBe(plain?.features);
    expect(made?.luminance.equals(plain?.luminance as Buffer)).toBe(true);
    expect(made?.guide.equals(plain?.guide as Buffer)).toBe(true);
  });

  it('小さなファイルが大きく膨らむように細工した PNG は、展開しきらずに読めない画像とする', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const raw = Buffer.alloc(20_000_000);
    expect(makeTarget(interlacedPng(480, 640, raw))).toBeNull();
    expect(log).toHaveBeenLastCalledWith(expect.objectContaining({ code: 'ERR_BUFFER_TOO_LARGE' }));
    // 検査するのは先頭の IHDR、pngjs が使うのは最後の IHDR
    const idat = pngChunk('IDAT', deflateSync(raw));
    const doubled = [pngHeader(480, 640, 8, 0), pngHeader(20_000, 20_000, 8, 1), idat, PNG_END];
    expect(makeTarget(Buffer.concat([PNG_SIGNATURE, ...doubled]))).toBeNull();
    expect(log).toHaveBeenLastCalledWith(new Error('PNG の IHDR が 1 つではありません'));
  });
});
