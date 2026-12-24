import QRCode from 'qrcode';
import type { ArConfig } from '../ar/config';
import { QUIET_ZONE } from './printQr';

/** AR の設定から決まるポスターの見た目。色は LP の開始ボタンの色 */
export type PosterStyle = { title: string; color: string; textColor: string };

export type Poster = {
  heading: string;
  /** 空なら描かない */
  message: string;
  url: string;
  color: string;
  textColor: string;
};

export function posterStyle({ title, lp }: ArConfig): PosterStyle {
  return { title, color: lp.buttonColor, textColor: lp.buttonTextColor };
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
};

const COLUMN = { centerX: WIDTH / 2, width: TEXT_WIDTH };
const HEADING: TextBox = { ...COLUMN, centerY: BAND_HEIGHT / 2, height: 800, max: 260, min: 120 };
const MESSAGE: TextBox = { ...COLUMN, centerY: 1220, height: 340, max: 110, min: 70 };
const CAPTION: TextBox = { ...COLUMN, centerY: 2880, height: 130, max: 90, min: 70 };
const URL_TEXT: TextBox = { ...COLUMN, centerY: 3170, height: 340, max: 60, min: 40 };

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

/**
 * 文字を、幅と高さに収まるいちばん大きな大きさで折り返す。語の途中で折らずに入る大きさが無ければ、文字ごとに折る。
 * measure は、文字の大きさを渡すと文字列の幅を返す関数
 */
export function fitText(
  text: string,
  box: { width: number; height: number; max: number; min: number },
  measure: (text: string, size: number) => number,
): { size: number; lines: string[] } {
  const characters = splitCharacters(text);
  for (const units of [splitWords(text), characters]) {
    for (let size = box.max; size >= box.min; size -= SIZE_STEP) {
      const fits = (line: string) => measure(line.trim(), size) <= box.width;
      const lines = wrap(units, fits);
      if (lines.every(fits) && lines.length * size * LINE_HEIGHT <= box.height) {
        return { size, lines };
      }
    }
  }
  return { size: box.min, lines: wrap(characters, (line) => measure(line, box.min) <= box.width) };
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

/** ポスターの PNG（そのまま保存できる data URL） */
export function createPoster({ heading, message, url, color, textColor }: Poster): string {
  return paintPng(WIDTH, HEIGHT, (g) => {
    g.fillStyle = color;
    g.fillRect(0, 0, WIDTH, BAND_HEIGHT);
    g.fillStyle = textColor;
    drawText(g, heading, HEADING, 700);
    g.fillStyle = BLACK;
    if (message !== '') drawText(g, message, MESSAGE, 700);
    drawText(g, 'スマホのカメラで QR コードを読み取ってください', CAPTION, 700);
    drawText(g, url, URL_TEXT, 400);
    drawQr(g, url, QR);
  });
}
