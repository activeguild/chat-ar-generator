function segment(marker: number, body: number[]): Buffer {
  const head = Buffer.from([0xff, marker, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([head, Buffer.from(body)]);
}

/**
 * 灰色一色のプログレッシブ JPEG。1 回目の走査は明るさ、残りは中身がほぼ空の走査。
 * components は、1 回目の走査に書く成分の数（同じ成分をくり返す）
 */
export function progressiveJpeg(
  width: number,
  height: number,
  scans: number,
  components = 1,
): Buffer {
  const blocks = Math.ceil(width / 8) * Math.ceil(height / 8);
  // ハフマン符号は 1 ビットの 0 だけ。DC は「差が 0」、AC は「残り 2^14 個の塊が空」（続く 14 ビットは 0）
  const table = (kind: number, value: number) => [kind, 1, ...Array(15).fill(0), value];
  const scan = (count: number, start: number, end: number, bits: number) =>
    Buffer.concat([
      segment(0xda, [count, ...Array(count).fill([1, 0]).flat(), start, end, 0]),
      Buffer.alloc(Math.ceil(bits / 8)),
    ]);
  const empty = scan(1, 1, 63, Math.ceil(blocks / 2 ** 14) * 15);
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    segment(0xdb, [0, ...Array(64).fill(1)]),
    segment(0xc2, [8, height >> 8, height & 255, width >> 8, width & 255, 1, 1, 0x11, 0]),
    segment(0xc4, table(0x00, 0)),
    segment(0xc4, table(0x10, 0xe0)),
    scan(components, 0, 0, blocks * components),
    ...Array(scans - 1).fill(empty),
    Buffer.from([0xff, 0xd9]),
  ]);
}
