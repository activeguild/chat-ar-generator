import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadPicture } from '../publish/printPoster';
import { cutOutImage } from './cutOutImage';

vi.mock('../publish/printPoster', () => ({ loadPicture: vi.fn() }));

const W = 255;
const image = { naturalWidth: 3, naturalHeight: 3 } as HTMLImageElement;
const drawImage = vi.fn();
const putImageData = vi.fn();
/** 画像の画素の明るさ（黒白だけ）。null は透明 */
let gray: (number | null)[];

beforeEach(() => {
  drawImage.mockClear();
  putImageData.mockClear();
  gray = [W, W, W, W, 0, W, W, W, W];
  vi.mocked(loadPicture).mockReset().mockResolvedValue(image);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ({
    drawImage,
    putImageData,
    getImageData: () => ({
      data: new Uint8ClampedArray(gray.flatMap((v) => (v === null ? [0, 0, 0, 0] : [v, v, v, W]))),
    }),
  })) as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
    this: HTMLCanvasElement,
    done: BlobCallback,
    type?: string,
  ) {
    done(new Blob([`${this.width}x${this.height}`], { type: type as string }));
  });
});

describe('cutOutImage（image-cutout.md）', () => {
  it('R2: 背景を透明にした、同じ大きさの PNG を返す', async () => {
    const file = await cutOutImage('/ar/p1/image-1.jpg', false);
    expect(loadPicture).toHaveBeenCalledWith('/ar/p1/image-1.jpg');
    expect(drawImage).toHaveBeenCalledWith(image, 0, 0);
    const [pixels, x, y] = putImageData.mock.calls[0] as [
      { data: Uint8ClampedArray },
      number,
      number,
    ];
    expect([x, y]).toEqual([0, 0]);
    expect([...pixels.data].filter((_, i) => i % 4 === 3)).toEqual([0, 0, 0, 0, W, 0, 0, 0, 0]);
    expect([file.name, file.type, await file.text()]).toEqual(['cutout.png', 'image/png', '3x3']);
  });

  it('R5: all を渡すと、囲まれた所も透明にする', async () => {
    const ring = [W, W, W, W, W, W, 0, 0, 0, W, W, 0, W, 0, W, W, 0, 0, 0, W, W, W, W, W, W];
    const middle = async (all: boolean) => {
      gray = ring;
      vi.mocked(loadPicture).mockResolvedValue({ naturalWidth: 5, naturalHeight: 5 } as never);
      await cutOutImage('/a.png', all);
      return putImageData.mock.lastCall?.[0].data[12 * 4 + 3];
    };
    expect(await middle(false)).toBe(W);
    expect(await middle(true)).toBe(0);
  });

  it.each([
    ['この画像の背景は、すでに透明です', Array(9).fill(null)],
    ['背景が 1 色の画像ではないため、透明にできません', [0, 60, 120, 180, 0, W, 90, 150, 210]],
    ['画像の全体が同じ色のため、透明にできません', Array(9).fill(W)],
  ])('R7: 「%s」と断り、書き出さない', async (message, pixels) => {
    gray = pixels;
    await expect(cutOutImage('/a.png', false)).rejects.toThrow(message);
    expect(putImageData).not.toHaveBeenCalled();
  });

  it('R7: 読めない・描けない・書き出せないときは、原因をログに残して同じ文で断る', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const message = '画像の背景を透明にできませんでした。もう一度お試しください';
    vi.mocked(HTMLCanvasElement.prototype.toBlob).mockImplementation((done) => done(null));
    await expect(cutOutImage('/a.png', false)).rejects.toThrow(message);
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
    await expect(cutOutImage('/a.png', false)).rejects.toThrow(message);
    const broken = new DOMException('decode', 'EncodingError');
    vi.mocked(loadPicture).mockRejectedValue(broken);
    await expect(cutOutImage('/a.png', false)).rejects.toThrow(message);
    expect(log).toHaveBeenCalledTimes(3);
    expect(log).toHaveBeenLastCalledWith(broken);
  });

  it('決定 8: JPEG のときだけ、記録で生じた点を消す', async () => {
    // 7×7 の左上寄りに絵、右下に背景に近い点
    const spot = Array(49).fill(W);
    spot[8] = 0;
    spot[40] = 215;
    const left = async (src: string) => {
      gray = spot;
      vi.mocked(loadPicture).mockResolvedValue({ naturalWidth: 7, naturalHeight: 7 } as never);
      await cutOutImage(src, false);
      return putImageData.mock.lastCall?.[0].data[40 * 4 + 3];
    };
    expect(await left('/ar/p1/image-1.jpg')).toBe(0);
    expect(await left('/ar/p1/image-1.png')).toBe(W);
  });
});
