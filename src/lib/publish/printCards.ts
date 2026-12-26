import { A4, BLACK, drawQr, drawText, type Poster, paintPng, type TextBox } from './printPoster';

/** 名刺サイズ（91×55 mm）・300 dpi */
const CARD = { width: 1075, height: 650 };
const COLUMNS = 2;
const ROWS = 5;
const LEFT = (A4.width - CARD.width * COLUMNS) / 2;
const TOP = (A4.height - CARD.height * ROWS) / 2;

/** 切る目印の「＋」。腕の長さは 2 mm で、カードの中身（縁から 4 mm 以上内側）には届かない */
const MARK = { color: '#999999', arm: 24, line: 2 };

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
  const place = <T extends { centerX: number; centerY: number }>(box: T): T => ({
    ...box,
    centerX: left + box.centerX,
    centerY: top + box.centerY,
  });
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
  return paintPng(A4.width, A4.height, (g) => {
    for (let row = 0; row < ROWS; row += 1) {
      for (let column = 0; column < COLUMNS; column += 1) {
        drawCard(g, card, LEFT + column * CARD.width, TOP + row * CARD.height);
      }
    }
    g.fillStyle = MARK.color;
    const { arm, line } = MARK;
    for (let row = 0; row <= ROWS; row += 1) {
      for (let column = 0; column <= COLUMNS; column += 1) {
        const x = LEFT + column * CARD.width;
        const y = TOP + row * CARD.height;
        g.fillRect(x - arm, y - line / 2, arm * 2, line);
        g.fillRect(x - line / 2, y - arm, line, arm * 2);
      }
    }
  });
}
