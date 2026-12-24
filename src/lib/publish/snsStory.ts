import {
  drawEdged,
  drawScene,
  drawText,
  type LoadedPicture,
  type Poster,
  paintPng,
  type TextBox,
} from './printPoster';
import { drawScan, type ScanBoxes } from './snsPost';

/** ストーリーズや縦型の画面に出す画像の大きさ（縦長 9:16） */
export const STORY = { width: 1080, height: 1920 };

const SCENE_HEIGHT = 860;

// ストーリーズでは、上から 250 px・下から 340 px ほどに、アイコンや返信の欄が重なる。文字と絵はその間に置く
const TARGET_BOX = { x: 60, y: 282, width: 960, height: 566 };
const HEADING_COLUMN = { centerX: STORY.width / 2, width: 980 };
const HEADING: TextBox = { ...HEADING_COLUMN, centerY: 1000, height: 220, max: 130, min: 45 };
const HEADING_ONLY: TextBox = { ...HEADING_COLUMN, centerY: 700, height: 800, max: 200, min: 90 };

const CARD = { x: 50, y: 1140, width: 980, height: 430 };
const INFO = { centerX: 740, width: 540 };
const SCAN_BOXES: ScanBoxes = {
  qr: { centerX: 255, centerY: CARD.y + CARD.height / 2, size: 400 },
  // 札の幅では、これより大きいと初めの案内の文の「ます」だけが 3 行目に残る
  message: { ...INFO, centerY: 1240, height: 160, max: 35, min: 26 },
  caption: { ...INFO, centerY: 1360, height: 70, max: 34, min: 24 },
  url: { ...INFO, centerY: 1475, height: 140, max: 30, min: 16 },
};

/** ストーリーズや縦型の画面に出す告知の画像の PNG（data URL）。絵を渡すと、絵の入った並びにする */
export function createSnsStory(post: Poster, picture: LoadedPicture | null): string {
  return paintPng(STORY.width, STORY.height, (g) => {
    g.imageSmoothingQuality = 'high';
    g.fillStyle = post.color;
    g.fillRect(0, 0, STORY.width, STORY.height);
    if (picture?.kind === 'scene') {
      drawScene(g, picture.image, { x: 0, y: 0, width: STORY.width, height: SCENE_HEIGHT });
    }
    if (picture?.kind === 'target') drawEdged(g, picture.image, TARGET_BOX);
    g.fillStyle = post.textColor;
    drawText(g, post.heading, picture === null ? HEADING_ONLY : HEADING, 700);
    g.fillStyle = '#ffffff';
    g.fillRect(CARD.x, CARD.y, CARD.width, CARD.height);
    drawScan(g, post, picture, SCAN_BOXES);
  });
}
