import { BLACK, drawQr, drawText, type Poster, type TextBox } from './printPoster';
import { paintTiles, placeAt } from './tiles';

/** 約 6 cm 角・300 dpi */
const STICKERS = { width: 708, height: 708, columns: 3, rows: 4 };

// ここから下の場所は、シールの左上から測る
const CENTER = STICKERS.width / 2;
const BAND = { x: 48, y: 48, width: 612, height: 150 };
const HEADING: TextBox = {
  centerX: CENTER,
  centerY: BAND.y + BAND.height / 2,
  width: 564,
  height: 130,
  max: 75,
  min: 30,
};
const QR = { centerX: CENTER, centerY: 403, size: 400 };
const CAPTION: TextBox = {
  centerX: CENTER,
  centerY: 634,
  width: BAND.width,
  height: 50,
  max: 36,
  min: 30,
};

/** シールに載せる物。案内の文は、QR コードを小さくしないと入らない */
export type Sticker = Omit<Poster, 'message'>;

function drawSticker(g: CanvasRenderingContext2D, sticker: Sticker, left: number, top: number) {
  g.fillStyle = sticker.color;
  g.fillRect(left + BAND.x, top + BAND.y, BAND.width, BAND.height);
  g.fillStyle = sticker.textColor;
  drawText(g, sticker.heading, placeAt(HEADING, left, top), 700);
  g.fillStyle = BLACK;
  drawText(g, 'スマホのカメラで読み取ってください', placeAt(CAPTION, left, top), 700);
  drawQr(g, sticker.url, placeAt(QR, left, top), sticker.qrLogo);
}

/** 約 6 cm 角のシールを A4 に 12 枚並べた PNG（そのまま保存できる data URL） */
export function createStickers(sticker: Sticker): string {
  return paintTiles(STICKERS, (g, left, top) => drawSticker(g, sticker, left, top));
}
