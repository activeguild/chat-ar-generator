// @vitest-environment node
import { decode, encode } from 'jpeg-js';
import { describe, expect, it } from 'vitest';
import {
  DC_SCAN,
  type JpegScan,
  jpegFrame,
  jpegSegment,
  progressiveJpeg,
  REFINE_SCAN,
} from '../../../test/jpegFile';
import { limitJpeg } from './limitJpeg';

const BAD_FRAME = 'JPEG の画像の形が正しくありません';
const BAD_SCAN = 'JPEG の走査の形が正しくありません';
const CUT = 'JPEG が途中で終わっています';
const HIDDEN = 'JPEG の区切りの中に、別の走査があります';

function photo(): Buffer {
  const data = Buffer.alloc(40 * 24 * 4, 255);
  for (let i = 0; i < 40 * 24; i++) data.set([i % 256, (i * 7) % 256, (i * 13) % 256], i * 4);
  return encode({ data, width: 40, height: 24 }, 90).data;
}

/** SOI のすぐ後に入れる */
const insert = (data: Buffer, ...parts: Buffer[]) =>
  Buffer.concat([data.subarray(0, 2), ...parts, data.subarray(2)]);

const pixels = (data: Buffer) => Buffer.from(decode(data, { useTArray: true }).data);

/** 16×16 のプログレッシブ JPEG に、明るさの走査の後の走査を並べる */
const scans = (...list: JpegScan[]) => progressiveJpeg(16, 16, [DC_SCAN, ...list]);

// SOS と SOF が並んでいるように見えるデータ
const NOISE = Buffer.from('ffdaffc0'.repeat(200), 'hex');

describe('limitJpeg', () => {
  it('読む手間は、合計 1500 まで通し、超えたら例外にする', () => {
    // 明るさ 11、63 個の係数は 73。11 + 73 × 20 + (10 + 19) = 1500
    const many = Array<JpegScan>(20).fill(REFINE_SCAN);
    const last = (end: number) => scans(...many, { ...REFINE_SCAN, end });
    expect(() => limitJpeg(last(19))).not.toThrow();
    expect(() => limitJpeg(last(20))).toThrow('JPEG の走査が多すぎます');
    // 明るさだけ・係数 1 個だけの走査も、全部のマスを回る手間を数える（11 × 136 = 1496）
    for (const light of [DC_SCAN, { ...REFINE_SCAN, end: 1 }]) {
      expect(() => limitJpeg(scans(...Array(135).fill(light)))).not.toThrow();
      expect(() => limitJpeg(scans(...Array(136).fill(light)))).toThrow('JPEG の走査が多すぎます');
    }
  });

  it.each<[string, JpegScan]>([
    ['成分が無い', { ...DC_SCAN, ids: [] }],
    ['成分が 5 個', { ...DC_SCAN, ids: [1, 2, 3, 4, 5] }],
    ['同じ成分が 2 回', { ...DC_SCAN, ids: [1, 1] }],
    ['係数の範囲が逆', { ...REFINE_SCAN, start: 5, end: 4 }],
    ['係数が 64 番目以降', { ...REFINE_SCAN, end: 64 }],
    ['明るさ以外の係数で、成分が 2 個', { ...REFINE_SCAN, ids: [1, 2] }],
  ])('規格に合わない走査は例外にする: %s', (_, scan) => {
    expect(() => limitJpeg(scans(scan))).toThrow(BAD_SCAN);
  });

  it('4 個の成分をまとめた明るさの走査と、63 番目までの係数の走査は通す', () => {
    const together = { ...DC_SCAN, ids: [1, 2, 3, 4] };
    const data = progressiveJpeg(16, 16, [together, REFINE_SCAN], jpegFrame(16, 16, 4));
    expect(limitJpeg(data).equals(data)).toBe(true);
  });

  it.each([
    ['画像の大きさが無い', Buffer.alloc(0)],
    ['2 つある', Buffer.concat([jpegFrame(16, 16), jpegFrame(9000, 9000)])],
    ['幅が 0', jpegFrame(0, 16)],
    ['高さが 0', jpegFrame(16, 0)],
    ['成分が 5 個', jpegFrame(16, 16, 5)],
    ['短すぎる', jpegSegment(0xc2, [8, 0, 16])],
    ['長さが成分の数と合わない', jpegSegment(0xc2, [8, 0, 16, 0, 16, 1, 1, 0x11])],
  ])('画像の形が正しくないものは例外にする: %s', (_, frame) => {
    expect(() => limitJpeg(progressiveJpeg(16, 16, [DC_SCAN], frame))).toThrow(BAD_FRAME);
  });

  it('EXIF・色の設定・コメントと、終わりの後の動画は、中に走査と同じ並びがあっても外し、同じ絵になる', () => {
    const data = photo();
    const extras = [0xe0, 0xe1, 0xe2, 0xef, 0xfe].map((marker) => jpegSegment(marker, NOISE));
    const limited = limitJpeg(Buffer.concat([insert(data, ...extras), NOISE]));
    expect(limited.includes(NOISE)).toBe(false);
    expect(pixels(limited).equals(pixels(data))).toBe(true);
  });

  it('CMYK の JPEG を読むのに要る Adobe の情報（APP14）は残す', () => {
    const adobe = jpegSegment(0xee, Buffer.from('Adobe\0\x64\0\0\0\0\0', 'latin1'));
    const one = { ...DC_SCAN, ids: [1, 2, 3, 4] };
    const cmyk = progressiveJpeg(16, 16, [one], jpegFrame(16, 16, 4));
    expect(() => pixels(limitJpeg(cmyk))).toThrow('Unsupported color mode');
    expect(pixels(limitJpeg(insert(cmyk, adobe)))).toHaveLength(16 * 16 * 4);
  });

  it('途中の区切り（RST）と、マーカーの前の埋め草（0xFF）があっても読む', () => {
    const data = photo();
    const fill = Buffer.from([0xff, 0xff, 0xff]);
    expect(limitJpeg(insert(data, fill)).equals(limitJpeg(data))).toBe(true);
    const last = Buffer.concat([data.subarray(0, -2), fill, data.subarray(-2)]);
    expect(limitJpeg(last).equals(limitJpeg(data))).toBe(true);
    // 4 マスを、2 マスごとに区切る
    const frame = Buffer.concat([jpegFrame(16, 16), jpegSegment(0xdd, [0, 2])]);
    const plain = progressiveJpeg(16, 16, [DC_SCAN], frame);
    const restart = Buffer.concat([
      plain.subarray(0, -2),
      Buffer.from([0xff, 0xd0, 0, 0xff, 0xd9]),
    ]);
    expect(limitJpeg(restart).equals(restart)).toBe(true);
    expect(pixels(limitJpeg(restart)).equals(pixels(limitJpeg(scans())))).toBe(true);
  });

  it('途中で切れたもの・区切りをたどれないものは例外にする', () => {
    const data = photo();
    expect(() => limitJpeg(data.subarray(0, -2))).toThrow(CUT);
    expect(() => limitJpeg(insert(data, Buffer.from([0])))).toThrow(CUT);
    // 可逆圧縮（SOF3）
    expect(() => limitJpeg(insert(data, jpegSegment(0xc3, [0])))).toThrow(
      'JPEG に読めない区切りがあります: c3',
    );
  });

  it('表の中に走査や画像の大きさを隠したものは例外にする', () => {
    for (const hidden of ['ffda', 'ffc0', 'ffc2']) {
      const table = jpegSegment(0xdb, Buffer.from(hidden, 'hex'));
      expect(() => limitJpeg(insert(photo(), table))).toThrow(HIDDEN);
    }
  });

  it('走査の頭が途中で切れているものは例外にする', () => {
    const data = progressiveJpeg(16, 16, []);
    const header = [1, 1, 0, 1, 63, 0x10];
    const withScan = (scan: Buffer) =>
      limitJpeg(Buffer.concat([data.subarray(0, -2), scan, data.subarray(-2)]));
    expect(() => withScan(jpegSegment(0xda, header))).not.toThrow();
    for (let length = 0; length < header.length; length++) {
      // jpeg-js は、次の区切りのバイトを頭の続きとして読む
      const next = jpegSegment(0xdb, header.slice(length));
      const cut = jpegSegment(0xda, header.slice(0, length));
      expect(() => withScan(Buffer.concat([cut, next]))).toThrow(BAD_SCAN);
    }
    // 長さの欄だけが正しく、頭の途中でファイルが終わる
    const cut = jpegSegment(0xda, [1, 1, 0]);
    cut.writeUInt16BE(8, 2);
    expect(() => limitJpeg(Buffer.concat([data.subarray(0, -2), cut]))).toThrow(CUT);
  });
});
