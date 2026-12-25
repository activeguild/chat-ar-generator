// マスを作る処理は photo-qr-load.js に分ける。このファイルは編集画面の見本（アプリ）も読むので、
// アプリのビルドに無い qrcode.js の import() を置くと、ビルドが失敗する

// QR コードの規格が求める余白（マスの数）
const QUIET_ZONE = 4;
// 写真の短い辺に対する、QR コード（余白を含む）の大きさと、まわりの間隔
const SIZE = 0.22;
const GAP = 0.04;
// 1 マスの大きさの下限（px）。SNS などで縮められると、これより細かいマスはつぶれて読み取れない
const MIN_CELL = 3;
// 写真の幅に対する大きさの上限。これを超える小さな画面では、文字の入る所が無くなる
const MAX_SHARE = 0.6;

/** 写真の文字が無いとき、QR コードの横に入れる文 */
export const PHOTO_QR_GUIDE = 'QR コードから体験できます';

/** 写真（width×height）の下に入れる QR コードの、1 マス・全体・まわりの間隔・要る高さ（px）。入らなければ null */
export function photoQrSize(width, height, { size }) {
  const short = Math.min(width, height);
  const cells = size + QUIET_ZONE * 2;
  // 1 マスが整数の px でないと、マスの幅がそろわず読み取れないことがある
  const cell = Math.max(MIN_CELL, Math.floor((short * SIZE) / cells));
  const all = cells * cell;
  if (all > width * MAX_SHARE) return null;
  const gap = Math.round(short * GAP);
  return { cell, all, gap, height: all + gap * 2 };
}

/** 白地に黒の QR コードを、左上が (x, y) になるように描く */
export function drawPhotoQr(g, { size, data }, cell, x, y) {
  const all = (size + QUIET_ZONE * 2) * cell;
  g.fillStyle = '#ffffff';
  g.fillRect(x, y, all, all);
  g.fillStyle = '#000000';
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      if (!data[row * size + col]) continue;
      g.fillRect(x + (col + QUIET_ZONE) * cell, y + (row + QUIET_ZONE) * cell, cell, cell);
    }
  }
}
