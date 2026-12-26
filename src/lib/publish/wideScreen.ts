import {
  BLACK,
  drawEdged,
  drawQr,
  drawScene,
  drawText,
  type LoadedPicture,
  type Poster,
  paintPng,
  type QrBox,
  type TextBox,
} from './printPoster';
import { readableUrl } from './readableUrl';

/** 店頭のテレビ・会場のスクリーン・スライドに出す画像の大きさ（横長 16:9） */
export const SCREEN = { width: 1920, height: 1080 };

/** 左の色の地と、右の白い所の境目 */
const SIDE_LEFT = 1200;
const SCENE_HEIGHT = 740;

// テレビは画像の端を少し切って映すことがある。文字・QR コード・かざす画像は、端から 48 px より内側に置く
const TARGET_BOX = { x: 72, y: 72, width: 1056, height: 640 };
const HEADING_COLUMN = { centerX: SIDE_LEFT / 2, width: 1080 };
const HEADING: TextBox = { ...HEADING_COLUMN, centerY: 890, height: 260, max: 140, min: 50 };
const HEADING_ONLY: TextBox = {
  ...HEADING_COLUMN,
  centerY: SCREEN.height / 2,
  height: 900,
  max: 220,
  min: 90,
};

const SIDE = { centerX: (SIDE_LEFT + SCREEN.width) / 2, width: 620 };
const MESSAGE: TextBox = { ...SIDE, centerY: 128, height: 160, max: 46, min: 30 };
const QR: QrBox = { centerX: SIDE.centerX, centerY: 520, size: 620 };
const SCAN_CAPTION: TextBox = { ...SIDE, centerY: 875, height: 54, max: 40, min: 28 };
const POINT_LINE = { ...SIDE, height: 45, max: 34, min: 28 };
// 読める形に直せない %82%A0… は、小文字より幅が広い。300 文字がどれも収まる大きさまで縮める
const URL_TEXT: TextBox = { ...SIDE, centerY: 977, height: 108, max: 30, min: 16, last: 12 };
/** 案内の文が無いときに、残りを上下の真ん中に寄せる分 */
const NO_MESSAGE_SHIFT = -80;

const SCAN = [{ text: 'QR コードを読み取ると始まります', box: SCAN_CAPTION }];
// 1 つの文で渡すと「くだ／さい」で折れるので、読点で 2 行に分けておく
const POINT = [
  { text: 'QR コードで開き、', box: { ...POINT_LINE, centerY: 853 } },
  { text: '左の絵にかざしてください', box: { ...POINT_LINE, centerY: 898 } },
];

function shifted<Box extends { centerY: number }>(box: Box, by: number): Box {
  return { ...box, centerY: box.centerY + by };
}

/** 横長の画面に出す告知の画像の PNG（data URL）。絵を渡すと、絵の入った並びにする */
export function createWideScreen(post: Poster, picture: LoadedPicture | null): string {
  return paintPng(SCREEN.width, SCREEN.height, (g) => {
    g.imageSmoothingQuality = 'high';
    g.fillStyle = post.color;
    g.fillRect(0, 0, SIDE_LEFT, SCREEN.height);
    if (picture?.kind === 'scene') {
      drawScene(g, picture, { x: 0, y: 0, width: SIDE_LEFT, height: SCENE_HEIGHT });
    }
    if (picture?.kind === 'target') drawEdged(g, picture.image, TARGET_BOX);
    g.fillStyle = post.textColor;
    drawText(g, post.heading, picture === null ? HEADING_ONLY : HEADING, 700);
    const up = post.message === '' ? NO_MESSAGE_SHIFT : 0;
    g.fillStyle = BLACK;
    if (post.message !== '') drawText(g, post.message, MESSAGE, 700);
    for (const { text, box } of picture?.kind === 'target' ? POINT : SCAN) {
      drawText(g, text, shifted(box, up), 700);
    }
    drawText(g, readableUrl(post.url), shifted(URL_TEXT, up), 400);
    drawQr(g, post.url, shifted(QR, up), post.qrLogo);
  });
}
