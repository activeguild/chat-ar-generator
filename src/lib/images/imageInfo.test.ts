import { describe, expect, it } from 'vitest';
import { imageInfo } from './imageInfo';

function png(width: number, height: number): Buffer {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write('IHDR', 12, 'ascii');
  b.writeUInt32BE(width, 16);
  b.writeUInt32BE(height, 20);
  return b;
}

// SOI → APP0 → SOFn の順に並べた最小限の JPEG ヘッダー
function jpeg(width: number, height: number, sof = 0xc0): Buffer {
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x04, 0x00, 0x00]);
  const sofSeg = Buffer.alloc(11);
  sofSeg.writeUInt16BE(0xff00 | sof, 0);
  sofSeg.writeUInt16BE(9, 2);
  sofSeg.writeUInt8(8, 4);
  sofSeg.writeUInt16BE(height, 5);
  sofSeg.writeUInt16BE(width, 7);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, sofSeg]);
}

describe('imageInfo', () => {
  it('PNG の種類と大きさを読む', () => {
    expect(imageInfo(png(4096, 2048))).toEqual({ type: 'png', width: 4096, height: 2048 });
  });

  it('JPEG（ベースライン・プログレッシブ）の大きさを読む', () => {
    expect(imageInfo(jpeg(4096, 2048))).toEqual({ type: 'jpeg', width: 4096, height: 2048 });
    expect(imageInfo(jpeg(1000, 600, 0xc2))).toEqual({ type: 'jpeg', width: 1000, height: 600 });
  });

  it('SOF の前のセグメントを読み飛ばす', () => {
    const extra = Buffer.from([0xff, 0xe1, 0x00, 0x06, 1, 2, 3, 4]);
    const j = jpeg(800, 400);
    const withExif = Buffer.concat([j.subarray(0, 2), extra, j.subarray(2)]);
    expect(imageInfo(withExif)).toEqual({ type: 'jpeg', width: 800, height: 400 });
  });

  it('マーカーの前の埋め草（0xFF）を読み飛ばす', () => {
    const j = jpeg(800, 400);
    const padded = Buffer.concat([
      j.subarray(0, 2),
      Buffer.from([0xff, 0xff, 0xff]),
      j.subarray(2),
    ]);
    expect(imageInfo(padded)).toEqual({ type: 'jpeg', width: 800, height: 400 });
  });

  it.each([0x01, 0xd0, 0xd7])('長さを持たないマーカー（0x%s）を読み飛ばす', (marker) => {
    const j = jpeg(800, 400);
    const standalone = Buffer.concat([
      j.subarray(0, 2),
      Buffer.from([0xff, marker]),
      j.subarray(2),
    ]);
    expect(imageInfo(standalone)).toEqual({ type: 'jpeg', width: 800, height: 400 });
  });

  it.each([0x02, 0xcf - 0x10, 0xd8])('長さを持つマーカー（0x%s）は長さで読み飛ばす', (marker) => {
    const j = jpeg(800, 400);
    const segment = Buffer.from([0xff, marker, 0x00, 0x04, 0xff, 0xd0]);
    const withSegment = Buffer.concat([j.subarray(0, 2), segment, j.subarray(2)]);
    expect(imageInfo(withSegment)).toEqual({ type: 'jpeg', width: 800, height: 400 });
  });

  it('DHT（0xC4）・JPG（0xC8）・DAC（0xCC）は SOF ではない', () => {
    for (const marker of [0xc4, 0xc8, 0xcc]) {
      const notSof = jpeg(10, 10, marker);
      const real = jpeg(30, 20).subarray(8);
      expect(imageInfo(Buffer.concat([notSof, real]))).toEqual({
        type: 'jpeg',
        width: 30,
        height: 20,
      });
    }
  });

  it('SOF15（0xCF）まで SOF として読む', () => {
    expect(imageInfo(jpeg(7, 3, 0xcf))).toEqual({ type: 'jpeg', width: 7, height: 3 });
    expect(imageInfo(jpeg(7, 3, 0xd0))).toBeNull();
  });

  it('PNG でも JPEG でもないものは null', () => {
    expect(imageInfo(Buffer.from('GIF89a......................'))).toBeNull();
    expect(imageInfo(Buffer.alloc(0))).toBeNull();
  });

  it('途中で切れた JPEG・マーカーが壊れた JPEG は null', () => {
    expect(imageInfo(jpeg(800, 400).subarray(0, 12))).toBeNull();
    expect(imageInfo(Buffer.from([0xff, 0xd8, 0x00, 0xe0, 0x00, 0x04]))).toBeNull();
  });

  it('IHDR の無い PNG は null', () => {
    const b = png(10, 10);
    b.write('XXXX', 12, 'ascii');
    expect(imageInfo(b)).toBeNull();
    expect(imageInfo(png(10, 10).subarray(0, 20))).toBeNull();
  });
});

describe('imageInfo の境界', () => {
  it('IHDR の大きさまでちょうど 24 バイトの PNG も読む', () => {
    expect(imageInfo(png(4, 2).subarray(0, 24))).toEqual({ type: 'png', width: 4, height: 2 });
  });

  it('0xC0 より小さいマーカーは SOF ではない', () => {
    const below = Buffer.from([0xff, 0xbf, 0x00, 0x07, 0x08, 0x00, 0x07, 0x00, 0x09]);
    const j = jpeg(30, 20);
    expect(imageInfo(Buffer.concat([j.subarray(0, 2), below, j.subarray(2)]))).toEqual({
      type: 'jpeg',
      width: 30,
      height: 20,
    });
  });

  it('セグメントの頭が 0xFF でなければ null', () => {
    expect(
      imageInfo(Buffer.from([0xff, 0xd8, 0x00, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x01, 0x00, 0x02])),
    ).toBeNull();
  });

  it('JPEG の印（FF D8）は 2 バイトとも要る', () => {
    const rest = [0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x01, 0x00, 0x02];
    expect(imageInfo(Buffer.from([0x00, 0xd8, ...rest]))).toBeNull();
    expect(imageInfo(Buffer.from([0xff, 0x00, ...rest]))).toBeNull();
    expect(imageInfo(Buffer.from([0xff, 0xd8, ...rest]))).toEqual({
      type: 'jpeg',
      width: 2,
      height: 1,
    });
  });

  it('SOF の大きさの最後のバイトまであれば読み、1 バイト足りなければ null', () => {
    const sof = [0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x01, 0x00, 0x02];
    expect(imageInfo(Buffer.from(sof))).toEqual({ type: 'jpeg', width: 2, height: 1 });
    expect(imageInfo(Buffer.from(sof.slice(0, -1)))).toBeNull();
    expect(imageInfo(Buffer.from([0xff, 0xd8, 0xff]))).toBeNull();
  });
});
