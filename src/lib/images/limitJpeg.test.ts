// @vitest-environment node
import { decode, encode } from 'jpeg-js';
import { describe, expect, it } from 'vitest';
import { progressiveJpeg } from '../../../test/jpegFile';
import { limitJpeg } from './limitJpeg';

const TOO_MANY = 'JPEG の走査が多すぎます';

function photo(): Buffer {
  const data = Buffer.alloc(40 * 24 * 4, 255);
  for (let i = 0; i < 40 * 24; i++) data.set([i % 256, (i * 7) % 256, (i * 13) % 256], i * 4);
  const jpeg = encode({ data, width: 40, height: 24 }, 90).data;
  // jpeg-js が書く APP0（JFIF。長さ 16）は、読むときに外す
  return Buffer.concat([jpeg.subarray(0, 2), jpeg.subarray(20)]);
}

function segment(marker: number, body: Buffer): Buffer {
  const head = Buffer.from([0xff, marker, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([head, body]);
}

/** SOI のすぐ後に入れる */
const insert = (data: Buffer, ...parts: Buffer[]) =>
  Buffer.concat([data.subarray(0, 2), ...parts, data.subarray(2)]);

const pixels = (data: Buffer) => Buffer.from(decode(data, { useTArray: true }).data);

// 成分が 218 個ある SOS が 200 個並んでいるように見えるデータ
const NOISE = Buffer.from('ffda'.repeat(200), 'hex');

describe('limitJpeg', () => {
  it('走査は 100 回まで通し、101 回から例外にする', () => {
    expect(() => limitJpeg(progressiveJpeg(16, 16, 100))).not.toThrow();
    expect(() => limitJpeg(progressiveJpeg(16, 16, 101))).toThrow(TOO_MANY);
  });

  it('1 回の走査の成分は 4 個まで通し、5 個から例外にする', () => {
    expect(() => limitJpeg(progressiveJpeg(16, 16, 1, 4))).not.toThrow();
    expect(() => limitJpeg(progressiveJpeg(16, 16, 1, 5))).toThrow(TOO_MANY);
  });

  it('画素のデータは変えない', () => {
    const data = photo();
    expect(limitJpeg(data).equals(data)).toBe(true);
  });

  it('EXIF・色の設定・コメントと、終わりの後の動画に SOS と同じ並びがあっても通し、同じ絵になる', () => {
    const data = photo();
    const extras = [0xe1, 0xe2, 0xef, 0xfe].map((marker) => segment(marker, NOISE));
    const full = Buffer.concat([insert(data, ...extras), NOISE]);
    const limited = limitJpeg(full);
    expect(limited.includes(NOISE)).toBe(false);
    expect(pixels(limited).equals(pixels(data))).toBe(true);
  });

  it('CMYK の JPEG を読むのに要る Adobe の情報（APP14）は残す', () => {
    const adobe = segment(0xee, Buffer.from('Adobe\0\x64\0\0\0\0\0', 'latin1'));
    const data = insert(photo(), adobe);
    expect(limitJpeg(data).equals(data)).toBe(true);
  });

  it('マーカーの前の埋め草（0xFF）があっても読む', () => {
    const data = photo();
    expect(limitJpeg(insert(data, Buffer.from([0xff, 0xff]))).equals(data)).toBe(true);
  });

  it('区切りをたどれないもの・途中で切れたものは、元のデータのまま数える', () => {
    const data = photo();
    const cut = data.subarray(0, data.length - 2);
    expect(limitJpeg(cut)).toBe(cut);
    const broken = insert(data, Buffer.from([0]));
    expect(limitJpeg(broken)).toBe(broken);
    expect(() => limitJpeg(Buffer.concat([broken, NOISE]))).toThrow(TOO_MANY);
    // ファイルの終わりが、ちょうど SOS の並びで切れている
    const tail = Buffer.concat([cut, Buffer.from([0xff, 0xda])]);
    expect(limitJpeg(tail)).toBe(tail);
  });

  it('長さを偽った区切りの中に走査を隠しても、渡すデータに残る分はすべて数える', () => {
    // 量子化の表（DQT）は、jpeg-js では長さより多く読まれることがあるので、外さずに数える
    expect(() => limitJpeg(insert(photo(), segment(0xdb, NOISE)))).toThrow(TOO_MANY);
  });
});
