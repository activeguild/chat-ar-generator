/** 走査（SOS）の数の上限。プログレッシブの JPEG でも、ふつうは 10 回前後 */
const MAX_SCANS = 100;
/** 1 回の走査に入れられる色の成分の数（JPEG の規格の上限） */
const MAX_SCAN_COMPONENTS = 4;

const SOS = 0xda;
const EOI = 0xd9;
const APP0 = 0xe0;
const APP14 = 0xee;
const APP15 = 0xef;
const COM = 0xfe;

/** 走査の画素のデータの終わり。0xFF の後が 00（埋め草）と D0〜D7（区切り）なら、まだ途中 */
function scanEnd(data: Buffer, from: number): number {
  let at = from;
  while (at < data.length) {
    const next = data[at + 1] as number;
    if (data[at] === 0xff && next !== 0 && !(next >= 0xd0 && next <= 0xd7)) return at;
    at += 1;
  }
  return data.length;
}

/**
 * 画素を読むのに要らないもの（EXIF・色の設定・コメントと、終わりの後に付いた動画など）を外した JPEG。
 * 形が崩れていて区切りをたどれなければ、元のまま返す
 */
function withoutExtras(data: Buffer): Buffer {
  const parts = [data.subarray(0, 2)];
  let at = 2;
  while (at + 4 <= data.length && data[at] === 0xff) {
    const marker = data[at + 1] as number;
    // マーカーの前の 0xFF は埋め草として何個でも入れてよい
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    if (marker === EOI) break;
    const length = data.readUInt16BE(at + 2);
    const end = marker === SOS ? scanEnd(data, at + 2 + length) : at + 2 + length;
    // APP14（Adobe）が無いと、jpeg-js は CMYK の画像を読めない
    const extra = marker === COM || (marker >= APP0 && marker <= APP15 && marker !== APP14);
    if (!extra) parts.push(data.subarray(at, end));
    at = end;
  }
  if (data[at] !== 0xff || data[at + 1] !== EOI) return data;
  return Buffer.concat([...parts, data.subarray(at, at + 2)]);
}

/**
 * jpeg-js に渡す JPEG。読むのに長くかかるように細工されたものは例外にする。
 * jpeg-js は画素の数とメモリには上限を付けるが、走査の回数には付けない。中身がほぼ空の走査を何万回も
 * 並べた小さなファイルで、サーバーが何分も止まる。
 * 区切りのたどり方が jpeg-js と少しでも違うと数え漏れるので、渡すデータに出てくる SOS の並びをすべて数える
 * （正しい画素のデータには出てこない。EXIF などには偶然出るので、先に外す）
 */
export function limitJpeg(data: Buffer): Buffer {
  const jpeg = withoutExtras(data);
  let scans = 0;
  for (
    let at = jpeg.indexOf('ffda', 0, 'hex');
    at !== -1;
    at = jpeg.indexOf('ffda', at + 2, 'hex')
  ) {
    scans += 1;
    // SOS の後は、長さ 2 バイトと、成分の数 1 バイト
    if (scans > MAX_SCANS || (jpeg[at + 4] ?? 0) > MAX_SCAN_COMPONENTS) {
      throw new Error('JPEG の走査が多すぎます');
    }
  }
  return jpeg;
}
