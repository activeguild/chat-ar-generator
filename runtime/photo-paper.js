import { drawFrame, frameColors, frameLayout } from './photo-frame.js';

// 写真の文字の帯（photo-caption.md）。文字の大きさは写真の短い辺に対する割合で、帯の高さは文字の大きさに対する倍率
const CAPTION_FONT = 0.055;
const CAPTION_BAND = 2.6;
// 帯の幅のうち、文字を入れてよい割合
const CAPTION_WIDTH = 0.9;

/**
 * 写真（width×height）の下に付ける帯の高さと文字の大きさ（px）。長い文字は 1 行のまま縮める。
 * measure は、文字の大きさを渡すと文字列の幅を返す関数
 */
export function captionBand(width, height, measure) {
  const base = Math.min(width, height) * CAPTION_FONT;
  const fit = (width * CAPTION_WIDTH) / measure(base);
  return { height: Math.round(base * CAPTION_BAND), fontSize: base * Math.min(1, fit) };
}

// 写真の文字と日付を 2 行で入れるとき（photo-date.md）の、文字の大きさに対する倍率（帯の高さ・帯の中心から各行の中心まで・日付の大きさ）
const TWO_LINES = { band: 3.6, caption: -0.5, date: 0.65, dateFont: 0.7 };

/** 撮った日付（端末の時間帯） */
export function photoDay(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`;
}

/**
 * 写真（width×height）の下に入れる文字と日付の、帯の高さと各行（dy は帯の中心から行の中心まで。px）。
 * measure は、文字列と文字の大きさを渡すと幅を返す関数
 */
export function photoText(width, height, { caption, date }, measure) {
  const text = caption || date;
  if (!text) return { height: 0, lines: [] };
  const band = captionBand(width, height, (size) => measure(text, size));
  const first = { text, fontSize: band.fontSize, dy: 0 };
  if (!caption || !date) return { height: band.height, lines: [first] };
  const base = Math.min(width, height) * CAPTION_FONT;
  return {
    height: Math.round(base * TWO_LINES.band),
    lines: [
      { ...first, dy: base * TWO_LINES.caption },
      { text: date, fontSize: base * TWO_LINES.dateFont, dy: base * TWO_LINES.date },
    ],
  };
}

/**
 * 写真（width×height）に枠・文字・日付を継ぎ足した紙を canvas に描き、写真を重ねる場所（紙の中での左上）を返す。
 * 3D の編集画面の見本（src/lib/ar360/photoSample.ts）も同じ絵にするため、写真の決まりはここにまとめる。
 * family は LP の書体（CSS の font-family）
 */
export function drawPhotoPaper(canvas, width, height, { ui, lp, takenAt, family }) {
  const g = canvas.getContext('2d');
  const font = (size) => `700 ${size}px ${family}`;
  const content = {
    caption: (ui.photoCaption ?? '').trim(),
    date: ui.photoDate ? photoDay(takenAt) : '',
  };
  const band = photoText(width, height, content, (text, size) => {
    g.font = font(size);
    return g.measureText(text).width;
  });
  const frame = ui.photoFrame ?? 'none';
  const paper = frameLayout(width, height, frame, band.height);
  const colors = frameColors(frame, lp);
  canvas.width = paper.width;
  canvas.height = paper.height;
  drawFrame(g, paper, Math.min(width, height), frame, colors);
  g.fillStyle = colors.text;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const { text, fontSize, dy } of band.lines) {
    g.font = font(fontSize);
    g.fillText(text, paper.width / 2, paper.captionY + dy);
  }
  return { x: paper.x, y: paper.y };
}
