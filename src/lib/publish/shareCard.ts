import { drawText, type PosterStyle, paintPng, type TextBox } from './printPoster';

/** リンクを送ったときのカードの画像の大きさ（px） */
export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;

const CAPTION_HEIGHT = 130;
const TITLE_HEIGHT = CARD_HEIGHT - CAPTION_HEIGHT;
const COLUMN = { centerX: CARD_WIDTH / 2, width: 1040 };
const TITLE: TextBox = { ...COLUMN, centerY: TITLE_HEIGHT / 2, height: 420, max: 130, min: 60 };
const CAPTION: TextBox = {
  ...COLUMN,
  centerY: TITLE_HEIGHT + CAPTION_HEIGHT / 2,
  height: 70,
  max: 45,
  min: 30,
};
const BLACK = '#000000';

/** リンクを送ったときのカードの PNG（data URL）。色はポスターと同じく LP の開始ボタンの色 */
export function createShareCard({ title, color, textColor }: PosterStyle): string {
  return paintPng(CARD_WIDTH, CARD_HEIGHT, (g) => {
    g.fillStyle = color;
    g.fillRect(0, 0, CARD_WIDTH, TITLE_HEIGHT);
    g.fillStyle = textColor;
    drawText(g, title, TITLE, 700);
    g.fillStyle = BLACK;
    drawText(g, 'アプリ不要・スマホのブラウザで体験できる AR', CAPTION, 700);
  });
}
