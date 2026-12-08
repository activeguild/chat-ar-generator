export type ImageInfo = { type: 'png' | 'jpeg'; width: number; height: number };

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function pngInfo(data: Buffer): ImageInfo | null {
  if (data.length < 24 || data.toString('ascii', 12, 16) !== 'IHDR') return null;
  return { type: 'png', width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
}

// SOF0〜SOF15 のうち、DHT（C4）・JPG（C8）・DAC（CC）は大きさを持たない
function isStartOfFrame(marker: number): boolean {
  return marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
}

function jpegInfo(data: Buffer): ImageInfo | null {
  let offset = 2;
  // 大きさは SOF の 5〜8 バイト目にある。残りがそれより短ければ、どのセグメントでも読めない
  while (offset + 9 <= data.length) {
    if (data[offset] !== 0xff) return null;
    const marker = data[offset + 1] as number;
    // マーカーの前の 0xFF は埋め草として何個でも入れてよい
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    // TEM（01）と RST0〜7（D0〜D7）は長さを持たない
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    const length = data.readUInt16BE(offset + 2);
    if (isStartOfFrame(marker)) {
      return {
        type: 'jpeg',
        height: data.readUInt16BE(offset + 5),
        width: data.readUInt16BE(offset + 7),
      };
    }
    offset += 2 + length;
  }
  return null;
}

/** ファイルの先頭を読んで、PNG / JPEG の種類と大きさを返す。どちらでもなければ null */
export function imageInfo(data: Buffer): ImageInfo | null {
  if (data.subarray(0, 8).equals(PNG_SIGNATURE)) return pngInfo(data);
  if (data[0] === 0xff && data[1] === 0xd8) return jpegInfo(data);
  return null;
}
