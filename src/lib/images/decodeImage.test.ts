// @vitest-environment node
import { crc32, deflateSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { paintedPng } from '../../../test/paintedImage';
import { decodeImage } from './decodeImage';

function chunk(type: string, body: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, crc]);
}

/** インターレースの RGBA の PNG。raw は圧縮する前の中身で、2 つの IDAT に分ける */
function interlaced(width: number, height: number, raw: Buffer): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 1], 8);
  const data = deflateSync(raw);
  return Buffer.concat([
    paintedPng(1, 1, () => [0, 0, 0, 0]).subarray(0, 8),
    chunk('IHDR', header),
    chunk('IDAT', data.subarray(0, 5)),
    chunk('IDAT', data.subarray(5)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

describe('decodeImage', () => {
  it('インターレースの PNG も読む', () => {
    // 1×1 は 1 回目の走査だけ（行の頭の 1 バイトと、1 画素）
    const image = decodeImage(interlaced(1, 1, Buffer.from([0, 0xd7, 0x26, 0x3d, 255])));
    expect(image).toMatchObject({ width: 1, height: 1 });
    expect([...(image?.data ?? [])]).toEqual([0xd7, 0x26, 0x3d, 255]);
  });

  it('IHDR が 2 つある PNG は断る（後の IHDR で大きさが変わるため）', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const image = paintedPng(1, 1, () => [0, 0, 0, 255]);
    const doubled = Buffer.concat([image.subarray(0, 33), image.subarray(8)]);
    expect(decodeImage(image)).not.toBeNull();
    expect(decodeImage(doubled)).toBeNull();
    expect(log).toHaveBeenCalledWith(new Error('PNG の IHDR が 1 つではありません'));
  });

  it('画素の数より大きく膨らむインターレースの PNG は、展開しきる前に断る', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(decodeImage(interlaced(1, 1, Buffer.alloc(5_000_000)))).toBeNull();
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ code: 'ERR_BUFFER_TOO_LARGE' }));
  });
});
