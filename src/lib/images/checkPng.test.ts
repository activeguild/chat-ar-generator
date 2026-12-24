// @vitest-environment node
import { crc32, deflateSync } from 'node:zlib';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { checkPng } from './checkPng';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function chunk(type: string, body: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, crc]);
}

function header(width: number, height: number, depth: number, interlace: number): Buffer {
  const body = Buffer.alloc(13);
  body.writeUInt32BE(width, 0);
  body.writeUInt32BE(height, 4);
  // 色の種類 6 は、不透明度つきの RGB
  body.set([depth, 6, 0, 0, interlace], 8);
  return chunk('IHDR', body);
}

const END = chunk('IEND', Buffer.alloc(0));

/** raw は圧縮する前の画素。2 つの IDAT に分ける */
function interlaced(width: number, height: number, raw: Buffer, depth = 8): Buffer {
  const data = deflateSync(raw);
  return Buffer.concat([
    SIGNATURE,
    header(width, height, depth, 1),
    chunk('IDAT', data.subarray(0, 5)),
    chunk('IDAT', data.subarray(5)),
    END,
  ]);
}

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
    const data = interlaced(w, h, Buffer.alloc(rawSize(w, h, 8)), 16);
    expect(() => checkPng(data)).not.toThrow();
    expect(PNG.sync.read(data)).toMatchObject({ width: w, height: h });
  });

  it('画素の数から決まる大きさより膨らむインターレースの PNG は、展開しきる前に例外にする', () => {
    // 1×1 の上限は 8 + 2 + 7 = 17 バイト
    expect(() => checkPng(interlaced(1, 1, Buffer.alloc(17)))).not.toThrow();
    const tooLarge = expect.objectContaining({ code: 'ERR_BUFFER_TOO_LARGE' });
    expect(() => checkPng(interlaced(1, 1, Buffer.alloc(18)))).toThrow(tooLarge);
    expect(() => checkPng(interlaced(480, 640, Buffer.alloc(20_000_000)))).toThrow(tooLarge);
  });

  it('IHDR が 2 つある PNG は例外にする（後の IHDR で大きさと読み方が変わるため）', () => {
    const data = Buffer.concat([SIGNATURE, header(1, 1, 8, 0), header(1, 1, 8, 1), END]);
    expect(() => checkPng(data)).toThrow('PNG の IHDR が 1 つではありません');
  });

  it('インターレースでない PNG と、終わり（IEND）の後に余分なデータがある PNG は通す', () => {
    const plain = PNG.sync.write(new PNG({ width: 3, height: 2 }));
    expect(() => checkPng(plain)).not.toThrow();
    expect(() => checkPng(Buffer.concat([plain, header(1, 1, 8, 1)]))).not.toThrow();
  });
});
