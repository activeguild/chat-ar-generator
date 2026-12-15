import { describe, expect, it } from 'vitest';
import { mp3Seconds } from './mp3Info';

type Version = 1 | 2 | 2.5;

const VERSION_BITS: Record<Version, number> = { 1: 0b11, 2: 0b10, 2.5: 0b00 };

/**
 * MPEG オーディオ Layer III のフレーム。bitrateIndex・rateIndex は規格の表の番号。
 * 中身は 0 で埋める（長さだけが要る）
 */
function frame(version: Version, bitrateIndex: number, rateIndex: number, padding = 0): Buffer {
  const bitrates =
    version === 1
      ? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
      : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
  const rates = { 1: [44100, 48000, 32000], 2: [22050, 24000, 16000], 2.5: [11025, 12000, 8000] }[
    version
  ];
  const kbps = bitrates[bitrateIndex] as number;
  const rate = rates[rateIndex] as number;
  const length = Math.floor(((version === 1 ? 144 : 72) * kbps * 1000) / rate) + padding;
  const b = Buffer.alloc(length);
  b[0] = 0xff;
  // 同期（3 ビット）・版（2）・Layer III（01）・保護なし（1）
  b[1] = 0xe0 | (VERSION_BITS[version] << 3) | (0b01 << 1) | 1;
  b[2] = (bitrateIndex << 4) | (rateIndex << 2) | (padding << 1);
  return b;
}

const repeat = (b: Buffer, n: number) => Buffer.concat(Array.from({ length: n }, () => b));

function id3(size: number): Buffer {
  const head = Buffer.from([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0]);
  // 大きさは 7 ビットずつの 4 バイト（syncsafe）
  head[6] = (size >> 21) & 0x7f;
  head[7] = (size >> 14) & 0x7f;
  head[8] = (size >> 7) & 0x7f;
  head[9] = size & 0x7f;
  return Buffer.concat([head, Buffer.alloc(size)]);
}

describe('mp3Seconds', () => {
  it('MPEG-1 のフレームを数えて長さを出す（1 フレームは 1152 サンプル）', () => {
    // 44.1 kHz・128 kbps のフレームを 100 個 = 1152 × 100 / 44100 秒
    expect(mp3Seconds(repeat(frame(1, 9, 0), 100))).toBeCloseTo((1152 * 100) / 44100, 6);
  });

  it('MPEG-2 / 2.5 は 1 フレーム 576 サンプル。埋め草のあるフレームと可変ビットレートも数える', () => {
    const vbr = Buffer.concat([frame(2, 8, 1), frame(2, 2, 1, 1), frame(2, 14, 1)]);
    expect(mp3Seconds(vbr)).toBeCloseTo((576 * 3) / 24000, 6);
    expect(mp3Seconds(repeat(frame(2.5, 4, 2), 10))).toBeCloseTo((576 * 10) / 8000, 6);
  });

  it('先頭の ID3v2 のタグと、終わりの ID3v1 のタグや半端なバイトを読み飛ばす', () => {
    const tagged = Buffer.concat([
      id3(300),
      repeat(frame(1, 9, 1), 5),
      Buffer.concat([Buffer.from('TAG'), Buffer.alloc(125)]),
    ]);
    expect(mp3Seconds(tagged)).toBeCloseTo((1152 * 5) / 48000, 6);
    expect(mp3Seconds(Buffer.concat([frame(1, 9, 0), Buffer.from([0xff])]))).toBeCloseTo(
      1152 / 44100,
      6,
    );
  });

  it('ID3v2 のタグの後ろの埋め草（タグの大きさに入っていない 0）と、v2.4 の footer を読み飛ばす', () => {
    const padded = Buffer.concat([id3(300), Buffer.alloc(2000), repeat(frame(1, 9, 0), 5)]);
    expect(mp3Seconds(padded)).toBeCloseTo((1152 * 5) / 44100, 6);
    const footer = id3(100);
    footer[5] = 0x10;
    const withFooter = Buffer.concat([footer, Buffer.from('3DI'), Buffer.alloc(7), frame(1, 9, 0)]);
    expect(mp3Seconds(withFooter)).toBeCloseTo(1152 / 44100, 6);
    // 読み飛ばすのは、ID3v2 のタグの後ろの 0 だけ。0 以外が挟まっていれば MP3 とみなさない
    const junk = Buffer.concat([id3(300), Buffer.from([0, 0, 1]), repeat(frame(1, 9, 0), 5)]);
    expect(mp3Seconds(junk)).toBeNull();
    // タグが無ければ、先頭からフレームでなければならない（WAV などの中の偶然の並びを数えない）
    expect(mp3Seconds(Buffer.concat([Buffer.alloc(10), repeat(frame(1, 9, 0), 5)]))).toBeNull();
    const fake = Buffer.concat([Buffer.from('RIFF\0\0\0\0WAVE'), repeat(frame(1, 9, 0), 5)]);
    expect(mp3Seconds(fake)).toBeNull();
    // タグと 0 だけで終わるものは、フレームが無いので null
    expect(mp3Seconds(Buffer.concat([id3(10), Buffer.alloc(50)]))).toBeNull();
  });

  it('MP3 でないもの（フレームが 1 つも無い・Layer III でない・表に無い値）は null', () => {
    expect(mp3Seconds(Buffer.from('this is not an mp3 file'))).toBeNull();
    expect(mp3Seconds(Buffer.alloc(0))).toBeNull();
    expect(mp3Seconds(id3(10))).toBeNull();
    const layer2 = frame(1, 9, 0);
    layer2[1] = 0xe0 | (0b11 << 3) | (0b10 << 1) | 1;
    expect(mp3Seconds(layer2)).toBeNull();
    const reserved = frame(1, 9, 0);
    reserved[1] = 0xe0 | (0b01 << 3) | (0b01 << 1) | 1;
    expect(mp3Seconds(reserved)).toBeNull();
    const freeBitrate = frame(1, 9, 0);
    freeBitrate[2] = 0x00;
    expect(mp3Seconds(freeBitrate)).toBeNull();
    const badBitrate = frame(1, 9, 0);
    badBitrate[2] = 0xf0;
    expect(mp3Seconds(badBitrate)).toBeNull();
    const badRate = frame(1, 9, 0);
    badRate[2] = (9 << 4) | (3 << 2);
    expect(mp3Seconds(badRate)).toBeNull();
  });
});
