// @vitest-environment node
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { interlacedPng, PNG_END, PNG_SIGNATURE, pngHeader } from '../../../test/pngFile';
import { checkPng } from './checkPng';

/** インターレースの 7 回の走査を合わせた、展開後の大きさ */
function rawSize(width: number, height: number, bytesPerPixel: number): number {
  const passes = [
    [0, 0, 8, 8],
    [4, 0, 8, 8],
    [0, 4, 4, 8],
    [2, 0, 4, 4],
    [0, 2, 2, 4],
    [1, 0, 2, 2],
    [0, 1, 1, 2],
  ] as const;
  return passes.reduce((sum, [x, y, dx, dy]) => {
    const columns = Math.max(0, Math.ceil((width - x) / dx));
    const rows = Math.max(0, Math.ceil((height - y) / dy));
    return sum + (columns === 0 ? 0 : rows * (columns * bytesPerPixel + 1));
  }, 0);
}

describe('checkPng', () => {
  it.each([
    [1, 1],
    [1, 9],
    [9, 1],
    [33, 65],
  ])('いちばん大きい形式（1 画素 8 バイト）のインターレースの PNG（%i×%i）も通す', (w, h) => {
    const data = interlacedPng(w, h, Buffer.alloc(rawSize(w, h, 8)), 16);
    expect(() => checkPng(data)).not.toThrow();
    expect(PNG.sync.read(data)).toMatchObject({ width: w, height: h });
  });

  it('画素の数から決まる大きさより膨らむインターレースの PNG は、展開しきる前に例外にする', () => {
    // 1×1 の上限は 8 + 2 + 7 = 17 バイト
    expect(() => checkPng(interlacedPng(1, 1, Buffer.alloc(17)))).not.toThrow();
    const tooLarge = expect.objectContaining({ code: 'ERR_BUFFER_TOO_LARGE' });
    expect(() => checkPng(interlacedPng(1, 1, Buffer.alloc(18)))).toThrow(tooLarge);
    expect(() => checkPng(interlacedPng(480, 640, Buffer.alloc(20_000_000)))).toThrow(tooLarge);
  });

  it('IHDR が 2 つある PNG は例外にする（後の IHDR で大きさと読み方が変わるため）', () => {
    const data = Buffer.concat([
      PNG_SIGNATURE,
      pngHeader(1, 1, 8, 0),
      pngHeader(1, 1, 8, 1),
      PNG_END,
    ]);
    expect(() => checkPng(data)).toThrow('PNG の IHDR が 1 つではありません');
  });

  it('インターレースでない PNG と、終わり（IEND）の後に余分なデータがある PNG は通す', () => {
    const plain = PNG.sync.write(new PNG({ width: 3, height: 2 }));
    expect(() => checkPng(plain)).not.toThrow();
    expect(() => checkPng(Buffer.concat([plain, pngHeader(1, 1, 8, 1)]))).not.toThrow();
  });
});
