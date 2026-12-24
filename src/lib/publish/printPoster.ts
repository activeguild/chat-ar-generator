import QRCode from 'qrcode';
import { type ArConfig, isImageTracking } from '../ar/config';
import { panoramaFile } from '../ar360/scenes';
import { QUIET_ZONE } from './printQr';

/** ポスターに入れる絵。360 度は背景（scene）、画像トラッキングはかざす画像（target）。file は書き出したページのフォルダでの名前 */
type PosterPicture = { kind: 'scene' | 'target'; file: string };

/** 紙やカードの画像に使う、AR のタイトルと、LP の開始ボタンの色 */
export type ArLook = { title: string; color: string; textColor: string };

/** AR の設定から決まるポスターの見た目 */
export type PosterStyle = ArLook & { picture: PosterPicture };

export type Poster = {
  heading: string;
  /** 空なら描かない */
  message: string;
  url: string;
  color: string;
  textColor: string;
};

export function posterStyle(config: ArConfig): PosterStyle {
  const { title, lp } = config;
  const picture: PosterPicture = isImageTracking(config)
    ? { kind: 'target', file: config.target.file }
    : { kind: 'scene', file: panoramaFile(config.background) };
  return { title, color: lp.buttonColor, textColor: lp.buttonTextColor, picture };
}

export type LoadedPicture = { kind: PosterPicture['kind']; image: HTMLImageElement };

const PICTURE_TIMEOUT_MS = 15_000;

/** 描ける状態まで画像を読む。読めない・時間がかかりすぎるときは reject する */
export async function loadPicture(src: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = src;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error('絵の読み込みが時間切れです'));
      image.src = '';
    }, PICTURE_TIMEOUT_MS);
  });
  try {
    await Promise.race([image.decode(), timeout]);
  } finally {
    clearTimeout(timer);
  }
  return image;
}

/** QR コードを置く場所（中心と、まわりの余白まで含めた幅） */
export type QrBox = { centerX: number; centerY: number; size: number };

/** A4 の縦・300 dpi */
export const A4 = { width: 2480, height: 3508 };
const { width: WIDTH, height: HEIGHT } = A4;
const TEXT_WIDTH = 2080;
const BAND_HEIGHT = 1000;
const QR: QrBox = { centerX: WIDTH / 2, centerY: 2090, size: 1300 };

const LINE_HEIGHT = 1.3;
const SIZE_STEP = 5;
const FONT_FAMILY = '"Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif';
const WHITE = '#ffffff';
export const BLACK = '#000000';

/** 文字を置く場所（中心と大きさ）と、文字の大きさの上限・下限 */
export type TextBox = {
  centerX: number;
  centerY: number;
  width: number;
  height: number;
  max: number;
  min: number;
  /** 折り返した最後の行に、短い切れ端（3 文字まで）を残さない */
  noScrap?: boolean;
};

const COLUMN = { centerX: WIDTH / 2, width: TEXT_WIDTH };
const HEADING: TextBox = { ...COLUMN, centerY: BAND_HEIGHT / 2, height: 800, max: 260, min: 120 };
const MESSAGE: TextBox = { ...COLUMN, centerY: 1220, height: 340, max: 110, min: 70 };
const CAPTION: TextBox = { ...COLUMN, centerY: 2880, height: 130, max: 90, min: 70 };
const URL_TEXT: TextBox = { ...COLUMN, centerY: 3170, height: 340, max: 60, min: 40 };

/** 絵を入れたときの並び。文字と QR コードを寄せて、絵を大きく取る */
const PICTURE_BAND_HEIGHT = 560;
const PICTURE_BOTTOM = 2480;
const TARGET_MARGIN = { side: 200, top: 80, topAfterMessage: 20, bottom: 20 };
const PICTURE_HEADING: TextBox = {
  ...COLUMN,
  centerY: PICTURE_BAND_HEIGHT / 2,
  height: 440,
  max: 220,
  min: 110,
};
const PICTURE_MESSAGE: TextBox = { ...COLUMN, centerY: 690, height: 200, max: 90, min: 60 };
/** 案内の文を書いたときに、絵を始める高さ */
const PICTURE_TOP_AFTER_MESSAGE = 820;
const PICTURE_QR: QrBox = { centerX: 620, centerY: 2950, size: 800 };
const SIDE = { centerX: 1690, width: 1180 };
const SIDE_CAPTION: TextBox = { ...SIDE, centerY: 2760, height: 340, max: 90, min: 60 };
const SIDE_URL: TextBox = { ...SIDE, centerY: 3190, height: 320, max: 50, min: 30 };
const SIDE_STEP = { ...SIDE, height: 200, max: 75, min: 60 };
const TARGET_STEPS: { text: string; box: TextBox }[] = [
  { text: '① QR コードをカメラで読み取る', box: { ...SIDE_STEP, centerY: 2650 } },
  { text: '② 開いたら、上の絵にかざす', box: { ...SIDE_STEP, centerY: 2870 } },
];
/** 360 度画像の正面から切り出す横の割合（120 度）。広いと端がゆがみ、狭いと何の景色か分からない */
const SCENE_VIEW = 1 / 3;

const NO_LINE_START = /^[\p{Pe}\p{Pf}、。，．・：；？！,.:;?!ー〜…％%]/u;
const NO_LINE_END = /[\p{Ps}\p{Pi}]$/u;

/** 折り返してよい所で分ける。句読点・閉じ括弧は前の語に、開き括弧は次の語に付ける */
export function splitWords(text: string): string[] {
  const words: string[] = [];
  for (const { segment } of new Intl.Segmenter('ja', { granularity: 'word' }).segment(text)) {
    const last = words.at(-1);
    if (last !== undefined && (NO_LINE_START.test(segment) || NO_LINE_END.test(last))) {
      words[words.length - 1] = last + segment;
    } else {
      words.push(segment);
    }
  }
  return words;
}

function splitCharacters(text: string): string[] {
  return Array.from(new Intl.Segmenter('ja').segment(text), ({ segment }) => segment);
}

/** 行ごとの、語（か文字）の並び */
type Lines = string[][];

const lineText = (line: string[]) => line.join('').trim();

function wrap(units: string[], fits: (line: string) => boolean): Lines {
  const lines: Lines = [];
  let line: string[] = [];
  for (const unit of units) {
    if (line.length > 0 && !fits(lineText([...line, unit]))) {
      lines.push(line);
      line = [];
    }
    line.push(unit);
  }
  return [...lines, line];
}

const SCRAP_CHARACTERS = 3;
const KATAKANA_END = /[ァ-ヺー]$/;
const KATAKANA_START = /^[ァ-ヺー]/;

/** 最後の行が「ます」などの切れ端なら、切れ端でなくなるまで、前の行の終わりの語を移す。ほかの行の折り目は変えない */
function fillLastLine(lines: Lines, fits: (line: string) => boolean): Lines {
  const last = [...(lines.at(-1) ?? [])];
  const previous = [...(lines.at(-2) ?? [])];
  const isScrap = () => splitCharacters(lineText(last)).length <= SCRAP_CHARACTERS;
  if (!isScrap()) return lines;
  // ブラウザは「スマホ」を「スマ」と「ホ」に分けるので、カタカナの続く間は、語の頭まで移す
  const cutsKatakana = () =>
    KATAKANA_END.test(previous.join('')) && KATAKANA_START.test(last.join(''));
  while ((isScrap() || cutsKatakana()) && previous.length > 1) {
    last.unshift(previous.pop() as string);
  }
  if (previous.length === 0 || cutsKatakana() || !fits(lineText(last))) return lines;
  return [...lines.slice(0, -2), previous, last];
}

/**
 * 文字を、幅と高さに収まるいちばん大きな大きさで折り返す。語の途中で折らずに入る大きさが無ければ、文字ごとに折る。
 * measure は、文字の大きさを渡すと文字列の幅を返す関数
 */
export function fitText(
  text: string,
  box: Pick<TextBox, 'width' | 'height' | 'max' | 'min' | 'noScrap'>,
  measure: (text: string, size: number) => number,
): { size: number; lines: string[] } {
  const characters = splitCharacters(text);
  // 上限からの差が刻みで割り切れなくても、下限は必ず試す（試さないと、入る大きさがあるのに文字ごとに折る）
  const steps = Math.ceil((box.max - box.min) / SIZE_STEP);
  const sizes = Array.from({ length: steps + 1 }, (_, i) =>
    Math.max(box.max - i * SIZE_STEP, box.min),
  );
  for (const units of [splitWords(text), characters]) {
    for (const size of sizes) {
      const fits = (line: string) => measure(line, size) <= box.width;
      const lines = wrap(units, fits);
      if (
        lines.every((line) => fits(lineText(line))) &&
        lines.length * size * LINE_HEIGHT <= box.height
      ) {
        return { size, lines: (box.noScrap ? fillLastLine(lines, fits) : lines).map(lineText) };
      }
    }
  }
  const fits = (line: string) => measure(line, box.min) <= box.width;
  return { size: box.min, lines: wrap(characters, fits).map(lineText) };
}

/** 場所に収まる大きさで、折り返して中央そろえで描く。文字の色は、呼ぶ側が fillStyle に入れておく */
export function drawText(g: CanvasRenderingContext2D, text: string, box: TextBox, weight: number) {
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const font = (size: number) => `${weight} ${size}px ${FONT_FAMILY}`;
  const { size, lines } = fitText(text, box, (line, measured) => {
    g.font = font(measured);
    return g.measureText(line).width;
  });
  g.font = font(size);
  lines.forEach((line, i) => {
    const y = box.centerY + (i - (lines.length - 1) / 2) * size * LINE_HEIGHT;
    g.fillText(line, box.centerX, y);
  });
}

/** QR コードを、場所に収まるいちばん大きな整数の px のマスで描く。色は、呼ぶ側が fillStyle に入れておく */
export function drawQr(g: CanvasRenderingContext2D, url: string, box: QrBox) {
  const { size, data } = QRCode.create(url, { errorCorrectionLevel: 'M' }).modules;
  const scale = Math.floor(box.size / (size + QUIET_ZONE * 2));
  const left = Math.round(box.centerX - (scale * size) / 2);
  const top = Math.round(box.centerY - (scale * size) / 2);
  data.forEach((dark, i) => {
    if (dark)
      g.fillRect(left + (i % size) * scale, top + Math.floor(i / size) * scale, scale, scale);
  });
}

/** 白い紙を用意して描かせ、PNG の data URL にする */
export function paintPng(
  width: number,
  height: number,
  paint: (g: CanvasRenderingContext2D) => void,
): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d');
  if (g === null) throw new Error('キャンバスを使えません');
  g.fillStyle = WHITE;
  g.fillRect(0, 0, width, height);
  paint(g);
  const png = canvas.toDataURL('image/png');
  // 絵が大きすぎるなどで作れないとき、例外ではなく空の「data:,」が返る
  if (!png.startsWith('data:image/png')) throw new Error('画像を作れません');
  return png;
}

const SCAN = 'スマホのカメラで QR コードを読み取ってください';

function drawPlain(g: CanvasRenderingContext2D, poster: Poster) {
  g.fillStyle = poster.color;
  g.fillRect(0, 0, WIDTH, BAND_HEIGHT);
  g.fillStyle = poster.textColor;
  drawText(g, poster.heading, HEADING, 700);
  g.fillStyle = BLACK;
  if (poster.message !== '') drawText(g, poster.message, MESSAGE, 700);
  drawText(g, SCAN, CAPTION, 700);
  drawText(g, poster.url, URL_TEXT, 400);
  drawQr(g, poster.url, QR);
}

/** 絵を描く場所（左上と大きさ） */
type PictureBox = { x: number; y: number; width: number; height: number };

/** 360 度画像の正面で、場所をいっぱいに埋める。横に長すぎる画像は、高さいっぱいまでにして横を狭める */
export function drawScene(g: CanvasRenderingContext2D, image: HTMLImageElement, box: PictureBox) {
  const scale = Math.min((image.width * SCENE_VIEW) / box.width, image.height / box.height);
  const w = box.width * scale;
  const h = box.height * scale;
  const x = (image.width - w) / 2;
  const y = (image.height - h) / 2;
  g.drawImage(image, x, y, w, h, box.x, box.y, box.width, box.height);
}

/** 画像の全体を、場所の中央にいちばん大きく置いたときの場所 */
function fitPicture(image: HTMLImageElement, box: PictureBox): PictureBox {
  const scale = Math.min(box.width / image.width, box.height / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  return {
    x: box.x + (box.width - width) / 2,
    y: box.y + (box.height - height) / 2,
    width,
    height,
  };
}

/** 画像と地の色が似ていても、画像の端が分かるようにする */
const PICTURE_EDGE = 12;

/** 画像の全体を、場所の中央に、白いふちを付けて描く */
export function drawEdged(g: CanvasRenderingContext2D, image: HTMLImageElement, box: PictureBox) {
  const { x, y, width, height } = fitPicture(image, box);
  const edge = PICTURE_EDGE;
  g.fillStyle = WHITE;
  g.fillRect(x - edge, y - edge, width + edge * 2, height + edge * 2);
  g.drawImage(image, 0, 0, image.width, image.height, x, y, width, height);
}

/** かざす画像の全体を、余白の内側にいちばん大きく描く */
function drawTarget(g: CanvasRenderingContext2D, image: HTMLImageElement, top: number) {
  const { x, y, width, height } = fitPicture(image, {
    x: TARGET_MARGIN.side,
    y: top,
    width: WIDTH - TARGET_MARGIN.side * 2,
    height: PICTURE_BOTTOM - TARGET_MARGIN.bottom - top,
  });
  g.drawImage(image, 0, 0, image.width, image.height, x, y, width, height);
}

function drawWithPicture(
  g: CanvasRenderingContext2D,
  poster: Poster,
  { kind, image }: LoadedPicture,
) {
  const noMessage = poster.message === '';
  const top = noMessage ? PICTURE_BAND_HEIGHT : PICTURE_TOP_AFTER_MESSAGE;
  g.imageSmoothingQuality = 'high';
  if (kind === 'scene')
    drawScene(g, image, { x: 0, y: top, width: WIDTH, height: PICTURE_BOTTOM - top });
  else drawTarget(g, image, top + TARGET_MARGIN[noMessage ? 'top' : 'topAfterMessage']);
  g.fillStyle = poster.color;
  g.fillRect(0, 0, WIDTH, PICTURE_BAND_HEIGHT);
  g.fillStyle = poster.textColor;
  drawText(g, poster.heading, PICTURE_HEADING, 700);
  g.fillStyle = BLACK;
  if (!noMessage) drawText(g, poster.message, PICTURE_MESSAGE, 700);
  if (kind === 'scene') drawText(g, SCAN, SIDE_CAPTION, 700);
  else for (const { text, box } of TARGET_STEPS) drawText(g, text, box, 700);
  drawText(g, poster.url, SIDE_URL, 400);
  drawQr(g, poster.url, PICTURE_QR);
}

/** ポスターの PNG（そのまま保存できる data URL）。絵を渡すと、絵の入った並びにする */
export function createPoster(poster: Poster, picture: LoadedPicture | null = null): string {
  return paintPng(WIDTH, HEIGHT, (g) => {
    if (picture === null) drawPlain(g, poster);
    else drawWithPicture(g, poster, picture);
  });
}
