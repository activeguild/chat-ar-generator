const ORIENTATION_TAG = 0x0112;
const EXIF_HEADER = 'Exif\0\0';

/** EXIF の APP1 の本文（Exif\0\0 の後ろの TIFF）から Orientation を読む。読めなければ 1 */
function tiffOrientation(tiff: Buffer): number {
  if (tiff.length < 8) return 1;
  const order = tiff.toString('ascii', 0, 2);
  if (order !== 'II' && order !== 'MM') return 1;
  const little = order === 'II';
  const u16 = (at: number) => (little ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at));
  const u32 = (at: number) => (little ? tiff.readUInt32LE(at) : tiff.readUInt32BE(at));
  const ifd = u32(4);
  if (ifd + 2 > tiff.length) return 1;
  const count = u16(ifd);
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12;
    if (entry + 12 > tiff.length) return 1;
    if (u16(entry) !== ORIENTATION_TAG) continue;
    const value = u16(entry + 8);
    return value >= 1 && value <= 8 ? value : 1;
  }
  return 1;
}

/**
 * JPEG の EXIF の Orientation（1〜8）。無い・読めないときは 1（そのまま）。
 * スマホの写真は画素を撮ったセンサーの向きで保存し、見る向きをこの値で表す（ブラウザは当てて表示する）
 */
export function jpegOrientation(data: Buffer): number {
  if (data[0] !== 0xff || data[1] !== 0xd8) return 1;
  let offset = 2;
  // EXIF は画像の本体（SOS）より前のセグメントにある
  while (offset + 4 <= data.length) {
    if (data[offset] !== 0xff) return 1;
    const marker = data[offset + 1] as number;
    if (marker === 0xda) return 1;
    const length = data.readUInt16BE(offset + 2);
    const body = data.subarray(offset + 4, offset + 2 + length);
    if (marker === 0xe1 && body.toString('latin1', 0, 6) === EXIF_HEADER) {
      return tiffOrientation(body.subarray(6));
    }
    offset += 2 + length;
  }
  return 1;
}

/** 向きを当てた後の大きさ（5〜8 は 90 度回るので幅と高さが入れ替わる） */
export function orientedSize(
  width: number,
  height: number,
  orientation: number,
): { width: number; height: number } {
  return orientation >= 5 ? { width: height, height: width } : { width, height };
}
