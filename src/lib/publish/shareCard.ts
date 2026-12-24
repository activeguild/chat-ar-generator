import {
  type ArLook,
  BLACK,
  drawScene,
  drawText,
  fitPicture,
  type LoadedPicture,
  paintPng,
  type TextBox,
} from './printPoster';

/** リンクを送ったときのカードの画像の大きさ（px） */
export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;

const CAPTION_TEXT = 'アプリ不要・スマホのブラウザで体験できる AR';
const WHITE = '#ffffff';
const COLUMN = { centerX: CARD_WIDTH / 2, width: 1040 };

const CAPTION_HEIGHT = 130;
const TITLE_HEIGHT = CARD_HEIGHT - CAPTION_HEIGHT;
const TITLE: TextBox = { ...COLUMN, centerY: TITLE_HEIGHT / 2, height: 420, max: 130, min: 60 };
const CAPTION: TextBox = {
  ...COLUMN,
  centerY: TITLE_HEIGHT + CAPTION_HEIGHT / 2,
  height: 70,
  max: 45,
  min: 30,
};

/** 背景の景色を入れたときの並び。写真の PNG は大きくなるので、送れる上限（2 MB）に必ず収まる広さにとどめる */
const SCENE_HEIGHT = 400;
const SCENE_BAND_HEIGHT = 160;
const SCENE_TITLE: TextBox = {
  ...COLUMN,
  centerY: SCENE_HEIGHT + SCENE_BAND_HEIGHT / 2,
  height: 135,
  max: 90,
  // 絵文字は全角の文字より幅が広い。50 では 40 文字が 2 行に入らず、帯からはみ出す
  min: 40,
};
const SCENE_CAPTION: TextBox = { ...COLUMN, centerY: 595, height: 50, max: 36, min: 30 };

/** かざす画像を入れたときの並び */
const TARGET_BOX = { x: 60, y: 40, width: 480, height: 420 };
/** 画像と地の色が似ていても、画像の端が分かるようにする */
const TARGET_EDGE = 12;
const TARGET_TITLE: TextBox = {
  centerX: 860,
  centerY: TITLE_HEIGHT / 2,
  width: 580,
  height: 420,
  max: 100,
  min: 50,
};

function drawWithScene(g: CanvasRenderingContext2D, look: ArLook, image: HTMLImageElement) {
  drawScene(g, image, { x: 0, y: 0, width: CARD_WIDTH, height: SCENE_HEIGHT });
  g.fillStyle = look.color;
  g.fillRect(0, SCENE_HEIGHT, CARD_WIDTH, SCENE_BAND_HEIGHT);
  g.fillStyle = look.textColor;
  drawText(g, look.title, SCENE_TITLE, 700);
}

function drawTarget(g: CanvasRenderingContext2D, image: HTMLImageElement) {
  const { x, y, width, height } = fitPicture(image, TARGET_BOX);
  const edge = TARGET_EDGE;
  g.fillStyle = WHITE;
  g.fillRect(x - edge, y - edge, width + edge * 2, height + edge * 2);
  g.drawImage(image, 0, 0, image.width, image.height, x, y, width, height);
}

/** リンクを送ったときのカードの PNG（data URL）。色はポスターと同じく LP の開始ボタンの色。絵を渡すと、絵の入った並びにする */
export function createShareCard(look: ArLook, picture: LoadedPicture | null = null): string {
  return paintPng(CARD_WIDTH, CARD_HEIGHT, (g) => {
    g.imageSmoothingQuality = 'high';
    if (picture?.kind === 'scene') {
      drawWithScene(g, look, picture.image);
    } else {
      g.fillStyle = look.color;
      g.fillRect(0, 0, CARD_WIDTH, TITLE_HEIGHT);
      if (picture !== null) drawTarget(g, picture.image);
      g.fillStyle = look.textColor;
      drawText(g, look.title, picture === null ? TITLE : TARGET_TITLE, 700);
    }
    g.fillStyle = BLACK;
    drawText(g, CAPTION_TEXT, picture?.kind === 'scene' ? SCENE_CAPTION : CAPTION, 700);
  });
}
