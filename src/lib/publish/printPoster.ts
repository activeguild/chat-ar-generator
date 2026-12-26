import QRCode from 'qrcode';
import { type ArConfig, isImageTracking } from '../ar/config';
import { frontCuts } from '../ar360/front';
import { panoramaFile } from '../ar360/scenes';
import { drawLogo, logoHole, MIN_LOGO_VERSION, type QrLogo, WHITE } from './qrLogo';
import { readableUrl } from './readableUrl';

/** QR コードの規格が求める余白（マスの数） */
export const QUIET_ZONE = 4;

/** ポスターに入れる絵。360 度は背景（scene）、画像トラッキングはかざす画像（target）。file は書き出したページのフォルダでの名前、turn は背景の正面の向き */
type PosterPicture = { kind: 'scene' | 'target'; file: string; turn?: number | undefined };

/** 紙やカードの画像に使う、AR のタイトルと、LP の開始ボタンの色 */
export type ArLook = { title: string; color: string; textColor: string };

/** AR の設定から決まるポスターの見た目 */
export type PosterStyle = ArLook & {
  picture: PosterPicture;
  /** LP のロゴの、書き出したページのフォルダでの名前 */
  logo?: string | undefined;
};

export type Poster = {
  heading: string;
  /** 空なら描かない */
  message: string;
  url: string;
  color: string;
  textColor: string;
  /** QR コードの真ん中に入れるロゴ */
  qrLogo?: QrLogo | null;
};

export function posterStyle(config: ArConfig): PosterStyle {
  const { title, lp } = config;
  const picture: PosterPicture = isImageTracking(config)
    ? { kind: 'target', file: config.target.file }
    : { kind: 'scene', file: panoramaFile(config.background), turn: config.background.turn };
  const logo = lp.blocks.find((block) => block.type === 'logo')?.file;
  return { title, color: lp.buttonColor, textColor: lp.buttonTextColor, picture, logo };
}

export type LoadedPicture = Pick<PosterPicture, 'kind' | 'turn'> & { image: HTMLImageElement };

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
export const BLACK = '#000000';

/** 文字を置く場所（中心と大きさ）と、文字の大きさの上限・下限 */
export type TextBox = {
  centerX: number;
  centerY: number;
  width: number;
  height: number;
  max: number;
  min: number;
  /** 文字ごとに折っても min で入らないときにだけ使う、もっと小さな下限 */
  last?: number;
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

function wrap(units: string[], fits: (line: string) => boolean): string[] {
  const lines: string[] = [];
  let line = '';
  for (const unit of units) {
    if (line !== '' && !fits(line + unit)) {
      lines.push(line.trim());
      line = '';
    }
    line += unit;
  }
  return [...lines, line.trim()];
}

/** 大きいほうから試す、文字の大きさ */
function sizesDown(max: number, min: number): number[] {
  // 上限からの差が刻みで割り切れなくても、下限は必ず試す（試さないと、入る大きさがあるのに文字ごとに折る）
  const steps = Math.ceil((max - min) / SIZE_STEP);
  return Array.from({ length: steps + 1 }, (_, i) => Math.max(max - i * SIZE_STEP, min));
}

/**
 * 文字を、幅と高さに収まるいちばん大きな大きさで折り返す。語の途中で折らずに入る大きさが無ければ、文字ごとに折る。
 * それでも入らなければ、last があれば last まで小さくする。
 * measure は、文字の大きさを渡すと文字列の幅を返す関数
 */
export function fitText(
  text: string,
  box: Omit<TextBox, 'centerX' | 'centerY'>,
  measure: (text: string, size: number) => number,
): { size: number; lines: string[] } {
  const characters = splitCharacters(text);
  const { max, min, last = min } = box;
  // 最後の手段では、上下の行間を除いた、文字のある高さだけで見る（入る大きさがあるのに、さらに小さくしない）
  const tries = [
    { units: splitWords(text), sizes: sizesDown(max, min), outside: 0 },
    { units: characters, sizes: sizesDown(max, min), outside: 0 },
    { units: characters, sizes: sizesDown(min, last), outside: LINE_HEIGHT - 1 },
  ];
  for (const { units, sizes, outside } of tries) {
    for (const size of sizes) {
      const fits = (line: string) => measure(line.trim(), size) <= box.width;
      const lines = wrap(units, fits);
      if (lines.every(fits) && (lines.length * LINE_HEIGHT - outside) * size <= box.height) {
        return { size, lines };
      }
    }
  }
  return { size: last, lines: wrap(characters, (line) => measure(line, last) <= box.width) };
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

/** ロゴの場所を空けた、QR コードのマスの並び。隠れる分を直せるように、誤り訂正をいちばん強くする */
export function cellsAroundLogo(url: string, logo: QrLogo) {
  const strongest = { errorCorrectionLevel: 'H' } as const;
  const smallest = QRCode.create(url, strongest);
  const { size, data } =
    smallest.version < MIN_LOGO_VERSION
      ? QRCode.create(url, { ...strongest, version: MIN_LOGO_VERSION }).modules
      : smallest.modules;
  const { width, height } = logoHole(size, logo.image.width / logo.image.height);
  const x = (size - width) / 2;
  const y = (size - height) / 2;
  const open = Uint8Array.from(data);
  for (let row = y; row < y + height; row += 1)
    open.fill(0, row * size + x, row * size + x + width);
  return { size, data: open, hole: { x, y, width, height } };
}

/** QR コードを、場所に収まるいちばん大きな整数の px のマスで描く。色は、呼ぶ側が fillStyle に入れておく */
export function drawQr(
  g: CanvasRenderingContext2D,
  url: string,
  box: QrBox,
  logo: QrLogo | null = null,
) {
  const around = logo && cellsAroundLogo(url, logo);
  const { size, data } = around ?? QRCode.create(url, { errorCorrectionLevel: 'M' }).modules;
  const scale = Math.floor(box.size / (size + QUIET_ZONE * 2));
  const left = Math.round(box.centerX - (scale * size) / 2);
  const top = Math.round(box.centerY - (scale * size) / 2);
  data.forEach((dark, i) => {
    if (dark)
      g.fillRect(left + (i % size) * scale, top + Math.floor(i / size) * scale, scale, scale);
  });
  if (logo && around) {
    const { x, y } = around.hole;
    drawLogo(g, logo, around.hole, { left: left + x * scale, top: top + y * scale, cell: scale });
  }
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
  drawText(g, readableUrl(poster.url), URL_TEXT, 400);
  drawQr(g, poster.url, QR, poster.qrLogo);
}

/** 絵を描く場所（左上と大きさ） */
type PictureBox = { x: number; y: number; width: number; height: number };

/** 360 度画像の正面で、場所をいっぱいに埋める。横に長すぎる画像は、高さいっぱいまでにして横を狭める */
export function drawScene(
  g: CanvasRenderingContext2D,
  { image, turn }: LoadedPicture,
  box: PictureBox,
) {
  const scale = Math.min((image.width * SCENE_VIEW) / box.width, image.height / box.height);
  const w = box.width * scale;
  const h = box.height * scale;
  const y = (image.height - h) / 2;
  for (const x of frontCuts(image.width, w, turn)) {
    g.drawImage(image, x, y, w, h, box.x, box.y, box.width, box.height);
  }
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

function drawWithPicture(g: CanvasRenderingContext2D, poster: Poster, picture: LoadedPicture) {
  const { kind, image } = picture;
  const noMessage = poster.message === '';
  const top = noMessage ? PICTURE_BAND_HEIGHT : PICTURE_TOP_AFTER_MESSAGE;
  g.imageSmoothingQuality = 'high';
  if (kind === 'scene')
    drawScene(g, picture, { x: 0, y: top, width: WIDTH, height: PICTURE_BOTTOM - top });
  else drawTarget(g, image, top + TARGET_MARGIN[noMessage ? 'top' : 'topAfterMessage']);
  g.fillStyle = poster.color;
  g.fillRect(0, 0, WIDTH, PICTURE_BAND_HEIGHT);
  g.fillStyle = poster.textColor;
  drawText(g, poster.heading, PICTURE_HEADING, 700);
  g.fillStyle = BLACK;
  if (!noMessage) drawText(g, poster.message, PICTURE_MESSAGE, 700);
  if (kind === 'scene') drawText(g, SCAN, SIDE_CAPTION, 700);
  else for (const { text, box } of TARGET_STEPS) drawText(g, text, box, 700);
  drawText(g, readableUrl(poster.url), SIDE_URL, 400);
  drawQr(g, poster.url, PICTURE_QR, poster.qrLogo);
}

/** ポスターの PNG（そのまま保存できる data URL）。絵を渡すと、絵の入った並びにする */
export function createPoster(poster: Poster, picture: LoadedPicture | null = null): string {
  return paintPng(WIDTH, HEIGHT, (g) => {
    if (picture === null) drawPlain(g, poster);
    else drawWithPicture(g, poster, picture);
  });
}
