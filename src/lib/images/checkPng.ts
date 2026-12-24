import { inflateSync } from 'node:zlib';

/**
 * PNG を pngjs で読む前に確かめる。読ませてはいけないものは例外にする。
 * pngjs はインターレースの PNG を、展開後の大きさに上限を付けずに展開する。小さなファイルが数 GB に
 * 膨らんでサーバーが落ちるのを避けるため、先に上限つきで展開してみる（インターレースでなければ pngjs が上限を付ける）
 */
export function checkPng(data: Buffer): void {
  const headers: Buffer[] = [];
  const parts: Buffer[] = [];
  // 先頭の 8 バイトは署名。チャンクは、長さ 4・種類 4・中身・CRC 4 の順
  for (let at = 8; at + 8 <= data.length; ) {
    const length = data.readUInt32BE(at);
    const type = data.toString('latin1', at + 4, at + 8);
    if (type === 'IEND') break;
    const body = data.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') headers.push(body);
    if (type === 'IDAT') parts.push(body);
    at += 12 + length;
  }
  const [header] = headers;
  // pngjs は後の IHDR で上書きするので、2 つあると、ここで確かめた大きさと違う大きさで読まれる
  if (header === undefined || headers.length > 1) {
    throw new Error('PNG の IHDR が 1 つではありません');
  }
  if (header[12] !== 1) return;
  const width = header.readUInt32BE(0);
  const height = header.readUInt32BE(4);
  // 1 画素は最大 8 バイト。行の頭の 1 バイトは、7 回の走査の行を合わせても高さの 2 倍 + 7 を超えない
  inflateSync(Buffer.concat(parts), { maxOutputLength: width * height * 8 + height * 2 + 7 });
}
