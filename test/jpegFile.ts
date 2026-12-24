export function jpegSegment(marker: number, body: ArrayLike<number>): Buffer {
  const head = Buffer.from([0xff, marker, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([head, Buffer.from(Array.from(body))]);
}

/** 走査。ids は成分の番号、start・end は係数の範囲、approximation は 0 なら初回、0x10 なら精度を上げる回 */
export type JpegScan = { ids: number[]; start: number; end: number; approximation: number };

export const DC_SCAN: JpegScan = { ids: [1], start: 0, end: 0, approximation: 0 };
/** 中身は空でも、jpeg-js が 1 マスごとに 63 個の係数をたどる、いちばん重い走査 */
export const REFINE_SCAN: JpegScan = { ids: [1], start: 1, end: 63, approximation: 0x10 };

export function jpegFrame(width: number, height: number, components = 1): Buffer {
  const ids = Array.from({ length: components }, (_, i) => [i + 1, 0x11, 0]).flat();
  return jpegSegment(0xc2, [
    8,
    height >> 8,
    height & 255,
    width >> 8,
    width & 255,
    components,
    ...ids,
  ]);
}

/** 灰色一色のプログレッシブ JPEG。frame を渡すと、画像の大きさの区切りをそれに替える */
export function progressiveJpeg(
  width: number,
  height: number,
  scans: JpegScan[],
  frame = jpegFrame(width, height),
): Buffer {
  const blocks = Math.ceil(width / 8) * Math.ceil(height / 8);
  // ハフマン符号は 1 ビットの 0 だけ。DC は「差が 0」、AC は「残り 2^14 個のマスが空」（続く 14 ビットは 0）
  const table = (kind: number, value: number) =>
    jpegSegment(0xc4, [kind, 1, ...Array(15).fill(0), value]);
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    jpegSegment(0xdb, [0, ...Array(64).fill(1)]),
    frame,
    table(0x00, 0),
    table(0x10, 0xe0),
    ...scans.flatMap(({ ids, start, end, approximation }) => {
      const bits = start === 0 ? blocks : Math.ceil(blocks / 2 ** 14) * 15;
      return [
        jpegSegment(0xda, [ids.length, ...ids.flatMap((id) => [id, 0]), start, end, approximation]),
        Buffer.alloc(Math.ceil((bits * ids.length) / 8)),
      ];
    }),
    Buffer.from([0xff, 0xd9]),
  ]);
}
