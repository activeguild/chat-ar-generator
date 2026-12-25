import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readImageColors } from './readImageColors';

const file = new File(['x'], 'logo.png', { type: 'image/png' });
let made: HTMLCanvasElement[];
let context: {
  imageSmoothingEnabled: boolean;
  drawImage: ReturnType<typeof vi.fn>;
  getImageData: ReturnType<typeof vi.fn>;
};

function stubBitmap(width: number, height: number) {
  const bitmap = { width, height, close: vi.fn() };
  const create = vi.fn(async () => bitmap);
  vi.stubGlobal('createImageBitmap', create);
  return { bitmap, create };
}

beforeEach(() => {
  made = [];
  context = {
    imageSmoothingEnabled: true,
    // 描く時点で、なめらかに縮める設定が切れていること
    drawImage: vi.fn(() => expect(context.imageSmoothingEnabled).toBe(false)),
    getImageData: vi.fn((_x: number, _y: number, width: number, height: number) => ({
      data: new Uint8ClampedArray(width * height * 4).fill(255),
    })),
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    made.push(this);
    return context as unknown as CanvasRenderingContext2D;
  } as unknown as HTMLCanvasElement['getContext']);
});
afterEach(() => vi.unstubAllGlobals());

describe('readImageColors（image-colors.md の R1・R4）', () => {
  it('長い辺を 200 画素に縮めた絵の色を数え、読んだ画像を手放す', async () => {
    const { bitmap, create } = stubBitmap(4096, 2048);
    await expect(readImageColors(file)).resolves.toEqual({
      main: [{ color: '#FFFFFF', share: 100 }],
      edge: '#FFFFFF',
    });
    expect(create).toHaveBeenCalledWith(file);
    expect(context.drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 200, 100);
    expect(context.getImageData).toHaveBeenCalledWith(0, 0, 200, 100);
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });

  it.each([
    [100, 60, 100, 60],
    [1000, 4000, 50, 200],
    [4096, 2, 200, 1],
    [2, 4096, 1, 200],
  ])('%i×%i の画像は %i×%i で数える（引き伸ばさない）', async (w, h, ow, oh) => {
    stubBitmap(w, h);
    await readImageColors(file);
    expect(made.map((c) => [c.width, c.height])).toEqual([[ow, oh]]);
  });

  it('画像を読めなければ、ログに残して null を返す', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = new DOMException('decode', 'InvalidStateError');
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(broken));
    await expect(readImageColors(file)).resolves.toBeNull();
    expect(log).toHaveBeenCalledWith(broken);
  });

  it('描けないときも null を返し、読んだ画像を手放す', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { bitmap } = stubBitmap(10, 10);
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
    await expect(readImageColors(file)).resolves.toBeNull();
    expect(log).toHaveBeenCalledTimes(1);
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });
});
