import { A4, BLACK, drawQr, drawText, type Poster, paintPng, type TextBox } from './printPoster';

/**
 * 折る所の高さ（300 dpi）。上から のりしろ 27 mm・裏の面 100 mm・表の面 100 mm・底の面 70 mm。
 * 印刷した面を外側にして折ると、表と裏が三角の 2 つの面になる
 */
const FOLDS = { tab: 319, ridge: 1500, base: 2681 } as const;
const FACE_HEIGHT = FOLDS.base - FOLDS.ridge;

const FOLD_LINE = { color: '#999999', line: 4, dash: 24 };
const GUIDE_COLOR = '#737373';
const CENTER = { centerX: A4.width / 2, width: 2080 };
const TAB_GUIDE: TextBox = { ...CENTER, centerY: FOLDS.tab / 2, height: 120, max: 60, min: 60 };
const BASE_LINE = { ...CENTER, height: 120, max: 60, min: 60 };
const BASE_GUIDES: { text: string; box: TextBox }[] = [
  { text: '① 印刷した面を外側にして、3 本の点線で折る', box: { ...BASE_LINE, centerY: 3040 } },
  {
    text: '② 「のりしろ」にのりを付けて、この面の内側に貼る',
    box: { ...BASE_LINE, centerY: 3150 },
  },
];

// ここから下の場所は、面の左上から測る
const PANEL = { x: 120, y: 80, width: 1330, height: FACE_HEIGHT - 160 };
const COLUMN = { centerX: PANEL.x + PANEL.width / 2, width: 1170 };
const HEADING: TextBox = { ...COLUMN, centerY: 430, height: 580, max: 200, min: 90 };
const HEADING_ONLY: TextBox = { ...HEADING, centerY: PANEL.y + PANEL.height / 2, height: 860 };
const MESSAGE: TextBox = { ...COLUMN, centerY: 910, height: 280, max: 75, min: 60 };
const QR = { centerX: 1920, centerY: 480, size: 800 };
const CAPTION_LINE = { centerX: 1920, width: 860, height: 120, max: 90, min: 90 };
const CAPTIONS: { text: string; box: TextBox }[] = [
  { text: 'スマホのカメラで', box: { ...CAPTION_LINE, centerY: 935 } },
  { text: '読み取ってください', box: { ...CAPTION_LINE, centerY: 1045 } },
];

function drawFace(g: CanvasRenderingContext2D, pop: Poster) {
  g.fillStyle = pop.color;
  g.fillRect(PANEL.x, PANEL.y, PANEL.width, PANEL.height);
  g.fillStyle = pop.textColor;
  drawText(g, pop.heading, pop.message === '' ? HEADING_ONLY : HEADING, 700);
  if (pop.message !== '') drawText(g, pop.message, MESSAGE, 700);
  g.fillStyle = BLACK;
  for (const { text, box } of CAPTIONS) drawText(g, text, box, 700);
  drawQr(g, pop.url, QR, pop.qrLogo);
}

/** 折って三角に立てる卓上 POP を、A4 の 1 枚に描いた PNG（そのまま保存できる data URL） */
export function createPop(pop: Poster): string {
  return paintPng(A4.width, A4.height, (g) => {
    g.setTransform(1, 0, 0, 1, 0, FOLDS.ridge);
    drawFace(g, pop);
    // 裏の面は、折ると上下が返るので、逆さに描いておく
    g.setTransform(-1, 0, 0, -1, A4.width, FOLDS.ridge);
    drawFace(g, pop);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = GUIDE_COLOR;
    drawText(g, 'のりしろ', TAB_GUIDE, 400);
    for (const { text, box } of BASE_GUIDES) drawText(g, text, box, 400);
    g.fillStyle = FOLD_LINE.color;
    const { line, dash } = FOLD_LINE;
    for (const fold of Object.values(FOLDS)) {
      for (let x = 0; x < A4.width; x += dash * 2) g.fillRect(x, fold - line / 2, dash, line);
    }
  });
}
