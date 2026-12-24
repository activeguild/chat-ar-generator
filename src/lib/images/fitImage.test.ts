import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fitImage } from './fitImage';

const MB = 1024 * 1024;
const limits = { bytes: 5 * MB, width: 4096, height: 4096 };

function image(size: number, type = 'image/jpeg'): File {
  const file = new File(['x'], 'photo', { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

function sized(size: number, type: string): Blob {
  const blob = new Blob(['y'.repeat(Math.min(size, 9))], { type });
  Object.defineProperty(blob, 'size', { value: size });
  return blob;
}

function stubBitmap(width: number, height: number) {
  const bitmap = { width, height, close: vi.fn() };
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => bitmap),
  );
  return bitmap;
}

/** 書き出した回ごとの、大きさ・種類・画質 */
let made: [number, number, string, number | undefined][];
/** 書き出した回ごとのバイト数（足りなければ最後の値） */
let bytes: number[];
/** 不透明でない画素の行（無ければ -1） */
let clearRow: number;
let readRows: number[];
const drawImage = vi.fn();

beforeEach(() => {
  made = [];
  bytes = [MB];
  clearRow = -1;
  readRows = [];
  drawImage.mockClear();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ({
    drawImage,
    getImageData: (_x: number, y: number, w: number, h: number) => {
      readRows.push(h);
      const data = new Uint8ClampedArray(w * h * 4).fill(255);
      if (clearRow >= y && clearRow < y + h) data[((clearRow - y) * w + w - 1) * 4 + 3] = 254;
      return { data };
    },
  })) as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
    this: HTMLCanvasElement,
    done: BlobCallback,
    type?: string,
    quality?: number,
  ) {
    const size = bytes[Math.min(made.length, bytes.length - 1)] as number;
    made.push([this.width, this.height, type as string, quality]);
    done(sized(size, type as string));
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('fitImage（upload-auto-fit.md）', () => {
  it('R2: 上限ちょうどの画像は、選んだファイルのまま返す', async () => {
    const bitmap = stubBitmap(4096, 4096);
    const file = image(5 * MB);
    await expect(fitImage(file, limits)).resolves.toBe(file);
    expect(made).toEqual([]);
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });

  it.each([
    [6000, 4000, 4096, 2731],
    [4097, 4096, 4096, 4095],
    [4000, 6000, 2731, 4096],
    [50000, 5, 4096, 1],
  ])('R1: %i×%i の画像を %i×%i の JPEG に縮める', async (w, h, ow, oh) => {
    const bitmap = stubBitmap(w, h);
    const fitted = await fitImage(image(MB), limits);
    expect(made).toEqual([[ow, oh, 'image/jpeg', 0.92]]);
    expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0, ow, oh);
    expect(fitted).toBeInstanceOf(File);
    expect([fitted.name, fitted.type]).toEqual(['photo', 'image/jpeg']);
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });

  it('R1: 横と縦で上限が違うときも、両方に収める', async () => {
    stubBitmap(11008, 5504);
    await fitImage(image(MB), { bytes: 10 * MB, width: 8192, height: 4096 });
    stubBitmap(8000, 8000);
    await fitImage(image(MB), { bytes: 10 * MB, width: 8192, height: 4096 });
    expect(made.map(([w, h]) => [w, h])).toEqual([
      [8192, 4096],
      [4096, 4096],
    ]);
  });

  it('R1: バイト数だけが超えるときは、大きさを保って画質を下げ、足りなければ 0.8 倍ずつ縮める', async () => {
    stubBitmap(1000, 500);
    bytes = [9 * MB, 8 * MB, 5 * MB + 1, 5 * MB];
    await fitImage(image(5 * MB + 1), limits);
    expect(made).toEqual([
      [1000, 500, 'image/jpeg', 0.92],
      [1000, 500, 'image/jpeg', 0.8],
      [1000, 500, 'image/jpeg', 0.65],
      [800, 400, 'image/jpeg', 0.92],
    ]);
  });

  it('R3: 透過のある PNG は PNG のまま、大きさだけを下げる', async () => {
    stubBitmap(5000, 5000);
    // 最後の行の最後の画素だけがわずかに透ける
    clearRow = 4095;
    bytes = [6 * MB, 4 * MB];
    const fitted = await fitImage(image(6 * MB, 'image/png'), limits);
    expect(made).toEqual([
      [4096, 4096, 'image/png', undefined],
      [3277, 3277, 'image/png', undefined],
    ]);
    expect(fitted.type).toBe('image/png');
  });

  it('R3: 透過の無い PNG は JPEG にする。画素は少しずつ読む', async () => {
    stubBitmap(600, 5000);
    await fitImage(image(6 * MB, 'image/png'), limits);
    expect(made).toEqual([[492, 4096, 'image/jpeg', 0.92]]);
    expect(readRows.reduce((a, b) => a + b)).toBe(4096);
    expect(Math.max(...readRows)).toBeLessThanOrEqual(256);
  });

  it('R6: ブラウザが読めなければ、ログに残して元の画像を返す', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = new DOMException('decode', 'InvalidStateError');
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(broken));
    const file = image(6 * MB);
    await expect(fitImage(file, limits)).resolves.toBe(file);
    expect(log).toHaveBeenCalledWith(broken);
  });

  it('R6: 描けない・書き出せないときも元の画像を返し、読んだ画像を手放す', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const bitmap = stubBitmap(5000, 5000);
    const file = image(6 * MB);
    vi.mocked(HTMLCanvasElement.prototype.toBlob).mockImplementation((done) => done(null));
    await expect(fitImage(file, limits)).resolves.toBe(file);
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
    await expect(fitImage(file, limits)).resolves.toBe(file);
    expect(log).toHaveBeenCalledTimes(2);
    expect(bitmap.close).toHaveBeenCalledTimes(2);
  });

  it('R6: いくら縮めても収まらなければ、あきらめて元の画像を返す', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    stubBitmap(100, 100);
    bytes = [6 * MB];
    const file = image(6 * MB);
    await expect(fitImage(file, limits)).resolves.toBe(file);
    expect(log).toHaveBeenCalledTimes(1);
    expect(made.at(-1)?.slice(0, 2)).toEqual([1, 1]);
  });
});
