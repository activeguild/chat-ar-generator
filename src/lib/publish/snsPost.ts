import {
  BLACK,
  drawEdged,
  drawQr,
  drawScene,
  drawText,
  type LoadedPicture,
  type Poster,
  paintPng,
  type TextBox,
} from './printPoster';
import { readableUrl } from './readableUrl';

/** SNS に投稿する画像の大きさ（縦長 4:5） */
export const POST = { width: 1080, height: 1350 };

const PICTURE_HEIGHT = 760;
const BAND_BOTTOM = 960;

const HEADING_COLUMN = { centerX: POST.width / 2, width: 980 };
const BAND_HEADING: TextBox = {
  ...HEADING_COLUMN,
  centerY: (PICTURE_HEIGHT + BAND_BOTTOM) / 2,
  height: 185,
  max: 110,
  // 絵文字は全角の文字より幅が広い。40 文字がどれも帯に収まる大きさまで縮める
  min: 45,
};
const HEADING_ONLY: TextBox = {
  ...HEADING_COLUMN,
  centerY: BAND_BOTTOM / 2,
  height: 800,
  max: 180,
  min: 90,
};

const TARGET_BOX = { x: 60, y: 52, width: 960, height: 676 };

const QR = { centerX: 200, centerY: 1155, size: 370 };
const INFO = { centerX: 720, width: 640 };
const MESSAGE: TextBox = { ...INFO, centerY: 1065, height: 150, max: 40, min: 26 };
const CAPTION: TextBox = { ...INFO, centerY: 1185, height: 60, max: 34, min: 24 };
// 読める形に直せない %82%A0… は、小文字より幅が広い。300 文字がどれも収まる大きさまで縮める
const URL_TEXT: TextBox = { ...INFO, centerY: 1275, height: 100, max: 28, min: 16, last: 12 };
/** 案内の文が無いときに、残りの文を QR コードの真ん中の高さに寄せる分 */
const NO_MESSAGE_SHIFT = QR.centerY - (CAPTION.centerY + URL_TEXT.centerY) / 2;

const SCAN = 'QR コードを読み取ると始まります';
const POINT = 'QR コードで開き、上の絵にかざしてください';

const shifted = (box: TextBox, by: number): TextBox => ({ ...box, centerY: box.centerY + by });

/** 白い帯の高さ */
export const SCAN_BAND_HEIGHT = POST.height - BAND_BOTTOM;

/** top から下の白い帯に、QR コードと案内を黒で描く。帯の地は、呼ぶ側が白くしておく */
export function drawScanBand(
  g: CanvasRenderingContext2D,
  post: Poster,
  picture: LoadedPicture | null,
  top: number,
) {
  const down = top - BAND_BOTTOM;
  const textDown = down + (post.message === '' ? NO_MESSAGE_SHIFT : 0);
  g.fillStyle = BLACK;
  if (post.message !== '') drawText(g, post.message, shifted(MESSAGE, down), 700);
  drawText(g, picture?.kind === 'target' ? POINT : SCAN, shifted(CAPTION, textDown), 700);
  drawText(g, readableUrl(post.url), shifted(URL_TEXT, textDown), 400);
  drawQr(g, post.url, { ...QR, centerY: QR.centerY + down }, post.qrLogo);
}

/** SNS にそのまま投稿できる告知の画像の PNG（data URL）。絵を渡すと、絵の入った並びにする */
export function createSnsPost(post: Poster, picture: LoadedPicture | null): string {
  return paintPng(POST.width, POST.height, (g) => {
    g.imageSmoothingQuality = 'high';
    const scene = picture?.kind === 'scene';
    if (scene) {
      drawScene(g, picture, { x: 0, y: 0, width: POST.width, height: PICTURE_HEIGHT });
    }
    const colorTop = scene ? PICTURE_HEIGHT : 0;
    g.fillStyle = post.color;
    g.fillRect(0, colorTop, POST.width, BAND_BOTTOM - colorTop);
    if (picture?.kind === 'target') drawEdged(g, picture.image, TARGET_BOX);
    g.fillStyle = post.textColor;
    drawText(g, post.heading, picture === null ? HEADING_ONLY : BAND_HEADING, 700);
    drawScanBand(g, post, picture, BAND_BOTTOM);
  });
}
