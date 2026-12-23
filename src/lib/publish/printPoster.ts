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

/** A4 の縦・300 dpi */
const WIDTH = 2480;
const HEIGHT = 3508;
const TEXT_WIDTH = 2080;
const BAND_HEIGHT = 1000;
const QR_TOP = 1440;
const QR_SIZE = 1300;

const LINE_HEIGHT = 1.3;
const SIZE_STEP = 5;
const FONT_FAMILY = '"Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif';
const WHITE = '#ffffff';
const BLACK = '#000000';

type TextBox = { centerY: number; height: number; max: number; min: number };

const HEADING: TextBox = { centerY: BAND_HEIGHT / 2, height: 800, max: 260, min: 120 };
const MESSAGE: TextBox = { centerY: 1220, height: 340, max: 110, min: 70 };
const CAPTION: TextBox = { centerY: 2880, height: 130, max: 90, min: 70 };
const URL_TEXT: TextBox = { centerY: 3170, height: 340, max: 60, min: 40 };

const NO_LINE_START = /^[\p{Pe}\p{Pf}、。，．・：；？！,.:;?!ー〜…％%]/u;
const NO_LINE_END = /[\p{Ps}\p{Pi}]$/u;
const SHORT_HIRAGANA = /^\p{Script=Hiragana}{1,2}$/u;
const KATAKANA_START = /^\p{Script=Katakana}/u;
const KATAKANA_END = /[\p{Script=Katakana}ー]$/u;

const SENTENCE_BREAK = /[\s、。，．！？!?]$/u;
/** 見出しのいちばん大きな文字で 1 行に入る長さ。これより長くつなぐと、折る所が無くなって文字が小さくなる */
const MAX_JOINED = 8;

/** 前の語とつなげて、間で折り返さないか */
function sticks(last: string, segment: string): boolean {
  if (NO_LINE_START.test(segment) || NO_LINE_END.test(last)) return true;
  if (last.length + segment.length > MAX_JOINED) return false;
  return (
    // ブラウザの辞書に無い語は「スマ」「ホ」のように分かれる
    (KATAKANA_END.test(last) && KATAKANA_START.test(segment)) ||
    // 「を」「でき」「ます」のような助詞・語尾だけが次の行に残ると読みにくい
    (SHORT_HIRAGANA.test(segment) && !SENTENCE_BREAK.test(last))
  );
}

/** 折り返してよい所で分ける。句読点・閉じ括弧・助詞は前の語に、開き括弧は次の語に付ける */
export function splitWords(text: string): string[] {
  const words: string[] = [];
  for (const { segment } of new Intl.Segmenter('ja', { granularity: 'word' }).segment(text)) {
    const last = words.at(-1);
    if (last !== undefined && sticks(last, segment)) {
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

function drawText(g: CanvasRenderingContext2D, text: string, box: TextBox, weight: number) {
  const font = (size: number) => `${weight} ${size}px ${FONT_FAMILY}`;
  const { size, lines } = fitText(text, { ...box, width: TEXT_WIDTH }, (line, measured) => {
    g.font = font(measured);
    return g.measureText(line).width;
  });
  g.font = font(size);
  lines.forEach((line, i) => {
    const y = box.centerY + (i - (lines.length - 1) / 2) * size * LINE_HEIGHT;
    g.fillText(line, WIDTH / 2, y);
  });
}

function drawQr(g: CanvasRenderingContext2D, url: string) {
  const { size, data } = QRCode.create(url, { errorCorrectionLevel: 'M' }).modules;
  const cells = size + QUIET_ZONE * 2;
  const scale = Math.floor(QR_SIZE / cells);
  const left = Math.round((WIDTH - scale * size) / 2);
  const top = Math.round(QR_TOP + (QR_SIZE - scale * size) / 2);
  data.forEach((dark, i) => {
    if (dark)
      g.fillRect(left + (i % size) * scale, top + Math.floor(i / size) * scale, scale, scale);
  });
}

/** ポスターの PNG（そのまま保存できる data URL） */
export function createPoster({ heading, message, url, color, textColor }: Poster): string {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const g = canvas.getContext('2d');
  if (g === null) throw new Error('キャンバスを使えません');
  g.fillStyle = WHITE;
  g.fillRect(0, 0, WIDTH, HEIGHT);
  g.fillStyle = color;
  g.fillRect(0, 0, WIDTH, BAND_HEIGHT);

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = textColor;
  drawText(g, heading, HEADING, 700);
  g.fillStyle = BLACK;
  if (message !== '') drawText(g, message, MESSAGE, 700);
  drawText(g, 'スマホのカメラで QR コードを読み取ってください', CAPTION, 700);
  drawText(g, url, URL_TEXT, 400);
  drawQr(g, url);

  const png = canvas.toDataURL('image/png');
  // 絵が大きすぎるなどで作れないとき、例外ではなく空の「data:,」が返る
  if (!png.startsWith('data:image/png')) throw new Error('ポスターの画像を作れません');
  return png;
}
