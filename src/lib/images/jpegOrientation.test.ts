import { encode as encodeJpeg } from 'jpeg-js';
import { describe, expect, it } from 'vitest';
import { jpegOrientation, orientedSize } from './jpegOrientation';

const plain = encodeJpeg({ width: 8, height: 8, data: Buffer.alloc(8 * 8 * 4, 255) }, 90).data;

/** EXIF の APP1（IFD0 に Orientation だけを持つ）。order は TIFF のバイト順 */
function exif(orientation: number, order: 'MM' | 'II' = 'MM', tag = 0x0112): Buffer {
  const little = order === 'II';
  const tiff = Buffer.alloc(8 + 2 + 12 + 4);
  tiff.write(order, 0, 'ascii');
  const u16 = (v: number, at: number) =>
    little ? tiff.writeUInt16LE(v, at) : tiff.writeUInt16BE(v, at);
  const u32 = (v: number, at: number) =>
    little ? tiff.writeUInt32LE(v, at) : tiff.writeUInt32BE(v, at);
  u16(42, 2);
  u32(8, 4);
  u16(1, 8);
  u16(tag, 10);
  u16(3, 12);
  u32(1, 14);
  u16(orientation, 18);
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const head = Buffer.from([0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([head, body]);
}

const withSegment = (segment: Buffer) =>
  Buffer.concat([plain.subarray(0, 2), segment, plain.subarray(2)]);

describe('jpegOrientation', () => {
  it('EXIF の Orientation を読む（ビッグエンディアン・リトルエンディアン）', () => {
    expect(jpegOrientation(withSegment(exif(6)))).toBe(6);
    expect(jpegOrientation(withSegment(exif(8, 'II')))).toBe(8);
    expect(jpegOrientation(withSegment(exif(1)))).toBe(1);
  });

  it('EXIF の前に別のセグメント（JFIF の APP0）があっても読む', () => {
    // jpeg-js が書く JPEG は先頭に APP0 を持つので、その後ろに入れる
    const app0Length = plain.readUInt16BE(4);
    const afterApp0 = 4 + app0Length;
    const data = Buffer.concat([plain.subarray(0, afterApp0), exif(3), plain.subarray(afterApp0)]);
    expect(plain[3]).toBe(0xe0);
    expect(jpegOrientation(data)).toBe(3);
  });

  it('EXIF が無い・Orientation が無い・値が 1〜8 の外なら 1（向きを変えない）', () => {
    expect(jpegOrientation(plain)).toBe(1);
    expect(jpegOrientation(withSegment(exif(6, 'MM', 0x0110)))).toBe(1);
    expect(jpegOrientation(withSegment(exif(9)))).toBe(1);
    expect(jpegOrientation(withSegment(exif(0)))).toBe(1);
  });

  it('壊れた EXIF・JPEG でないものは 1', () => {
    const broken = exif(6);
    broken.write('XX', 10, 'ascii');
    expect(jpegOrientation(withSegment(broken))).toBe(1);
    expect(jpegOrientation(withSegment(exif(6)).subarray(0, 20))).toBe(1);
    // TIFF のヘッダー（8 バイト）より短い
    expect(jpegOrientation(withSegment(exif(6)).subarray(0, 18))).toBe(1);
    // 項目の数が、セグメントに入っている項目より多い（Orientation に届く前に終わる）
    const short = exif(6, 'MM', 0x0110);
    short.writeUInt16BE(2, 4 + 6 + 8);
    expect(jpegOrientation(withSegment(short))).toBe(1);
    expect(jpegOrientation(Buffer.from('not a jpeg'))).toBe(1);
    // マーカーの位置に 0xFF が無い
    expect(jpegOrientation(Buffer.from([0xff, 0xd8, 0x00, 0x00, 0x00, 0x00]))).toBe(1);
    // 画像の本体の前でファイルが終わる
    expect(jpegOrientation(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x02]))).toBe(1);
  });

  it('IFD の位置がセグメントの外を指していれば 1', () => {
    const far = exif(6);
    far.writeUInt32BE(0xffff, 4 + 6 + 4);
    expect(jpegOrientation(withSegment(far))).toBe(1);
  });
});

describe('orientedSize', () => {
  it('5〜8（90 度回る向き）は幅と高さを入れ替える', () => {
    expect(orientedSize(640, 480, 1)).toEqual({ width: 640, height: 480 });
    expect(orientedSize(640, 480, 4)).toEqual({ width: 640, height: 480 });
    expect(orientedSize(640, 480, 5)).toEqual({ width: 480, height: 640 });
    expect(orientedSize(640, 480, 8)).toEqual({ width: 480, height: 640 });
  });
});
