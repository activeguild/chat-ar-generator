import {
  BLACK,
  drawQr,
  drawScene,
  drawText,
  fitPicture,
  type LoadedPicture,
  type Poster,
  paintPng,
  type TextBox,
} from './printPoster';

/** SNS に投稿する画像の大きさ（縦長 4:5） */
export const POST = { width: 1080, height: 1350 };

const PICTURE_HEIGHT = 760;
const BAND_BOTTOM = 960;
const WHITE = '#ffffff';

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
/** 画像と地の色が似ていても、画像の端が分かるようにする */
const TARGET_EDGE = 12;

const QR = { centerX: 200, centerY: 1155, size: 370 };
const INFO = { centerX: 720, width: 640 };
const MESSAGE: TextBox = { ...INFO, centerY: 1065, height: 150, max: 40, min: 26 };
const CAPTION: TextBox = { ...INFO, centerY: 1185, height: 60, max: 34, min: 24 };
const URL_TEXT: TextBox = { ...INFO, centerY: 1275, height: 100, max: 28, min: 16 };
/** 案内の文が無いときに、残りの文を QR コードの真ん中の高さに寄せる分 */
const NO_MESSAGE_SHIFT = QR.centerY - (CAPTION.centerY + URL_TEXT.centerY) / 2;

const SCAN = 'QR コードを読み取ると始まります';
const POINT = 'QR コードで開き、上の絵にかざしてください';

const shifted = (box: TextBox, by: number): TextBox => ({ ...box, centerY: box.centerY + by });

function drawTarget(g: CanvasRenderingContext2D, image: HTMLImageElement) {
  const { x, y, width, height } = fitPicture(image, TARGET_BOX);
  const edge = TARGET_EDGE;
  g.fillStyle = WHITE;
  g.fillRect(x - edge, y - edge, width + edge * 2, height + edge * 2);
  g.drawImage(image, 0, 0, image.width, image.height, x, y, width, height);
}

/** SNS にそのまま投稿できる告知の画像の PNG（data URL）。絵を渡すと、絵の入った並びにする */
export function createSnsPost(post: Poster, picture: LoadedPicture | null): string {
  return paintPng(POST.width, POST.height, (g) => {
    g.imageSmoothingQuality = 'high';
    const scene = picture?.kind === 'scene';
    if (scene) {
      drawScene(g, picture.image, { x: 0, y: 0, width: POST.width, height: PICTURE_HEIGHT });
    }
    const colorTop = scene ? PICTURE_HEIGHT : 0;
    g.fillStyle = post.color;
    g.fillRect(0, colorTop, POST.width, BAND_BOTTOM - colorTop);
    if (picture?.kind === 'target') drawTarget(g, picture.image);
    g.fillStyle = post.textColor;
    drawText(g, post.heading, picture === null ? HEADING_ONLY : BAND_HEADING, 700);
    g.fillStyle = BLACK;
    const shift = post.message === '' ? NO_MESSAGE_SHIFT : 0;
    if (post.message !== '') drawText(g, post.message, MESSAGE, 700);
    drawText(g, picture?.kind === 'target' ? POINT : SCAN, shifted(CAPTION, shift), 700);
    drawText(g, post.url, shifted(URL_TEXT, shift), 400);
    drawQr(g, post.url, QR);
  });
}
