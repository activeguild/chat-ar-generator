import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makePanoramaPreview, PREVIEW_FROM_BYTES } from './panoramaPreview';

const rough = new Blob(['rough'], { type: 'image/jpeg' });

function image(size: number): File {
  const file = new File(['x'], 'pano.jpg', { type: 'image/jpeg' });
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

function stubBitmap(width: number, height: number) {
  const bitmap = { width, height, close: vi.fn() };
  const create = vi.fn(async () => bitmap);
  vi.stubGlobal('createImageBitmap', create);
  return { bitmap, create };
}

let made: HTMLCanvasElement[];
let drawImage: ReturnType<typeof vi.fn>;
let toBlob: ReturnType<typeof vi.fn>;

beforeEach(() => {
  made = [];
  drawImage = vi.fn();
  toBlob = vi.fn((done: BlobCallback) => done(rough));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    made.push(this);
    return { drawImage } as unknown as CanvasRenderingContext2D;
  } as unknown as HTMLCanvasElement['getContext']);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(toBlob as never);
});
afterEach(() => vi.unstubAllGlobals());

describe('makePanoramaPreview（scene-fast-preview.md の R8・R10）', () => {
  it('長い辺を 640 画素に縮めた JPEG を作り、読んだ画像を手放す', async () => {
    const { bitmap, create } = stubBitmap(4096, 2048);
    const file = image(PREVIEW_FROM_BYTES + 1);
    await expect(makePanoramaPreview(file)).resolves.toBe(rough);
    expect(create).toHaveBeenCalledWith(file);
    expect(made.map((c) => [c.width, c.height])).toEqual([[640, 320]]);
    expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 640, 320);
    expect(toBlob.mock.calls[0]?.slice(1)).toEqual(['image/jpeg', 0.7]);
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });

  it.each([
    [1000, 4000, 160, 640],
    [500, 250, 500, 250],
    [8000, 2, 640, 1],
  ])('%i×%i の画像は %i×%i にする（縦横の比を保ち、引き伸ばさない）', async (w, h, ow, oh) => {
    stubBitmap(w, h);
    await makePanoramaPreview(image(PREVIEW_FROM_BYTES + 1));
    expect(made.map((c) => [c.width, c.height])).toEqual([[ow, oh]]);
  });

  it('300KB 以下の画像では作らない', async () => {
    const { create } = stubBitmap(4096, 2048);
    expect(PREVIEW_FROM_BYTES).toBe(300 * 1024);
    await expect(makePanoramaPreview(image(PREVIEW_FROM_BYTES))).resolves.toBeNull();
    expect(create).not.toHaveBeenCalled();
  });

  it('画像を読めなければ、ログに残して null を返す（画像は送れるように、投げない）', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = new DOMException('decode', 'InvalidStateError');
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(broken));
    await expect(makePanoramaPreview(image(PREVIEW_FROM_BYTES + 1))).resolves.toBeNull();
    expect(log).toHaveBeenCalledWith(broken);
  });

  it('描けないときも null を返し、読んだ画像を手放す', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { bitmap } = stubBitmap(4096, 2048);
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
    await expect(makePanoramaPreview(image(PREVIEW_FROM_BYTES + 1))).resolves.toBeNull();
    expect(log).toHaveBeenCalledTimes(1);
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });

  it('JPEG にできなかったときも、ログに残して null を返す', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { bitmap } = stubBitmap(4096, 2048);
    toBlob.mockImplementation((done: BlobCallback) => done(null));
    await expect(makePanoramaPreview(image(PREVIEW_FROM_BYTES + 1))).resolves.toBeNull();
    expect(log).toHaveBeenCalledTimes(1);
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });
});
