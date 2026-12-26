import { BLACK, drawQr, drawText, type Poster, type TextBox } from './printPoster';
import { paintTiles, placeAt } from './tiles';

/** 名刺サイズ（91×55 mm）・300 dpi */
const CARDS = { width: 1075, height: 650, columns: 2, rows: 5 };

// ここから下の場所は、カードの左上から測る
const PANEL = { x: 48, y: 48, width: 560, height: 554 };
const COLUMN = { centerX: PANEL.x + PANEL.width / 2, width: 490 };
const HEADING: TextBox = { ...COLUMN, centerY: 233, height: 310, max: 90, min: 45 };
const HEADING_ONLY: TextBox = {
  ...HEADING,
  centerY: PANEL.y + PANEL.height / 2,
  height: 490,
};
const MESSAGE: TextBox = { ...COLUMN, width: 510, centerY: 495, height: 160, max: 35, min: 30 };
const QR = { centerX: 827, centerY: 248, size: 400 };
const CAPTION: TextBox = { centerX: 827, centerY: 530, width: 400, height: 108, max: 40, min: 30 };

function drawCard(g: CanvasRenderingContext2D, card: Poster, left: number, top: number) {
  const place = <T extends { centerX: number; centerY: number }>(box: T) => placeAt(box, left, top);
  g.fillStyle = card.color;
  g.fillRect(left + PANEL.x, top + PANEL.y, PANEL.width, PANEL.height);
  g.fillStyle = card.textColor;
  drawText(g, card.heading, place(card.message === '' ? HEADING_ONLY : HEADING), 700);
  if (card.message !== '') drawText(g, card.message, place(MESSAGE), 700);
  g.fillStyle = BLACK;
  drawText(g, 'スマホのカメラで読み取ってください', place(CAPTION), 700);
  drawQr(g, card.url, place(QR), card.qrLogo);
}

/** 名刺サイズのカードを A4 に 10 枚並べた PNG（そのまま保存できる data URL） */
export function createCards(card: Poster): string {
  return paintTiles(CARDS, (g, left, top) => drawCard(g, card, left, top));
}
