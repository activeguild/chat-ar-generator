// MPEG オーディオ Layer III のビットレート（kbps）と標本化周波数（Hz）の表。番号 0（free）と 15 は使わない
const BITRATES_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const BITRATES_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const RATES: Record<number, number[]> = {
  3: [44100, 48000, 32000],
  2: [22050, 24000, 16000],
  0: [11025, 12000, 8000],
};

type Frame = { length: number; seconds: number };

function readFrame(data: Buffer, offset: number): Frame | null {
  if (offset + 4 > data.length) return null;
  const b1 = data[offset + 1] as number;
  const b2 = data[offset + 2] as number;
  if (data[offset] !== 0xff || (b1 & 0xe0) !== 0xe0) return null;
  const version = (b1 >> 3) & 0b11;
  const layer = (b1 >> 1) & 0b11;
  const rates = RATES[version];
  if (rates === undefined || layer !== 0b01) return null;
  const v1 = version === 0b11;
  const kbps = (v1 ? BITRATES_V1 : BITRATES_V2)[b2 >> 4] ?? 0;
  const rate = rates[(b2 >> 2) & 0b11];
  if (kbps === 0 || rate === undefined) return null;
  const padding = (b2 >> 1) & 1;
  const samples = v1 ? 1152 : 576;
  const length = Math.floor(((samples / 8) * kbps * 1000) / rate) + padding;
  return { length, seconds: samples / rate };
}

/** ID3v2 のタグの後ろ（タグが無ければ 0）。v2.4 の footer（10 バイト）があればその後ろ */
function afterId3(data: Buffer): number {
  if (data.length < 10 || data.toString('latin1', 0, 3) !== 'ID3') return 0;
  const size =
    (((data[6] as number) & 0x7f) << 21) |
    (((data[7] as number) & 0x7f) << 14) |
    (((data[8] as number) & 0x7f) << 7) |
    ((data[9] as number) & 0x7f);
  const footer = ((data[5] as number) & 0x10) !== 0 ? 10 : 0;
  return 10 + size + footer;
}

/**
 * ID3v2 のタグの後ろで、最初のフレームが置かれるはずの位置。タグの大きさに入っていない 0 の埋め草を
 * 置くエンコーダーがあるので、タグがあるときだけ 0 を読み飛ばす（0 以外は読み飛ばさない。
 * 広く探すと、ほかの形式の中の偶然の並びを MP3 と取り違える）
 */
function firstFrame(data: Buffer): number {
  const tagEnd = afterId3(data);
  if (tagEnd === 0) return 0;
  let offset = tagEnd;
  while (offset < data.length && data[offset] === 0) offset++;
  return offset;
}

/**
 * MP3 のフレームを先頭から数えて長さ（秒）を返す。最初のフレームが読めなければ null。
 * 可変ビットレートでも正しくなるよう、ヘッダーの推定ではなくすべてのフレームを足す
 */
export function mp3Seconds(data: Buffer): number | null {
  let offset = firstFrame(data);
  let seconds = 0;
  let frames = 0;
  // 終わりの ID3v1 のタグ（TAG）や半端なバイトに当たったら、そこまでを長さにする
  for (let frame = readFrame(data, offset); frame !== null; frame = readFrame(data, offset)) {
    seconds += frame.seconds;
    frames += 1;
    offset += frame.length;
  }
  return frames === 0 ? null : seconds;
}
