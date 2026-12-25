// 撮影ボタンの写真の飾り枠（docs/specs/photo-frame.md）。寸法はどれも、写真の短い辺に対する割合
const SIDE = 0.06;
const INSTANT_BOTTOM = 0.22;
// 白いふちが、白い画面（SNS など）の上でも写真の端だと分かるようにする
const EDGE_COLOR = '#d9d9d9';
// ふちの色や線だけで、白い画面の上でも写真の端が分かる枠
const NO_EDGE = new Set(['none', 'color', 'gold', 'stars']);
// 文字のある下のふちで、文字と、その外側の線・絵柄を離す幅
const CAPTION_CLEARANCE = 0.045;
const GOLD = '#b08d3a';
/**
 * ふちに絵柄を散らす枠。gap は並べる間隔（spread なら、これより詰めずに等分する）、inset と jitter は絵柄の中心の、紙の端からの距離とそのばらつき、
 * radius は絵柄の中心から端までの [最小, 最大]、tilt は傾きの [最小, 最大]（ハートと星は上下が分かる向きに保つ）。
 * colors は 2 でも 3 でも割り切れない数にする（上下・左右に 1 つずつ交互に置き、3 つに 1 つを小さくするので、
 * 割り切れると、辺ごと・大きさごとに色が片寄る）
 */
const PLACE = { gap: 0.056, inset: 0.029, jitter: 0.005, spread: true };
const SCATTERS = {
  confetti: {
    colors: ['#ff5a5f', '#ffb400', '#2ec4b6', '#3a86ff', '#b15eff'],
    gap: 0.045,
    inset: 0.028,
    jitter: 0.007,
    radius: [0.0126, 0.0126],
    tilt: [0, Math.PI],
    draw: drawConfetti,
  },
  sakura: {
    ...PLACE,
    colors: ['#ec7497', '#f9b3c6', '#f48fad', '#f7a1b9', '#f9b3c6'],
    radius: [0.018, 0.023],
    tilt: [0, Math.PI * 2],
    draw: drawBlossom,
  },
  snow: {
    ...PLACE,
    colors: ['#5c9bd1', '#ffffff', '#6fa8d8', '#4a8ac4', '#ffffff'],
    radius: [0.018, 0.023],
    tilt: [0, Math.PI],
    draw: drawSnowflake,
  },
  hearts: {
    ...PLACE,
    colors: ['#ee4f78', '#f78fa9', '#f26d8f', '#f9a9bd', '#e63c69'],
    radius: [0.018, 0.022],
    tilt: [-0.4, 0.4],
    draw: drawHeart,
  },
  stars: {
    ...PLACE,
    colors: ['#ffd968', '#ffffff', '#9fb4ff', '#ffd968', '#ffffff'],
    radius: [0.018, 0.022],
    tilt: [-0.45, 0.45],
    draw: drawStar,
  },
};

const GROUNDS = {
  gold: { ground: '#fffaf0', text: '#5c4413' },
  sakura: { ground: '#fff1f5', text: '#6b2038' },
  snow: { ground: '#dcebf8', text: '#173a5c' },
  hearts: { ground: '#ffeef2', text: '#6b1a33' },
  stars: { ground: '#141b3d', text: '#ffffff' },
};

/** 枠の地と、下のふちに入れる文字の色。枠が無ければ、文字の帯の色（LP の開始ボタンの色） */
export function frameColors(frame, lp) {
  if (frame === 'none' || frame === 'color') {
    return { ground: lp.buttonColor, text: lp.buttonTextColor };
  }
  return GROUNDS[frame] ?? { ground: '#ffffff', text: '#2b2b2b' };
}

/**
 * 写真（width×height）に枠を継ぎ足した紙の大きさ、紙の中での写真の左上、文字の中心の高さ（px）。
 * captionHeight は、文字を入れるのに要る高さ（文字が無ければ 0）
 */
export function frameLayout(width, height, frame, captionHeight) {
  const short = Math.min(width, height);
  const side = frame === 'none' ? 0 : Math.round(short * SIDE);
  const captionSpace =
    side && captionHeight ? captionHeight + Math.round(short * CAPTION_CLEARANCE) : captionHeight;
  const bottom = Math.max(
    frame === 'instant' ? Math.round(short * INSTANT_BOTTOM) : side,
    captionSpace,
  );
  return {
    x: side,
    y: side,
    width: width + side * 2,
    height: side + height + bottom,
    captionY: side + height + bottom / 2,
  };
}

/**
 * 紙の縁に沿って散らす絵柄（散らさない枠なら空）。同じ大きさの写真には、いつも同じ並びにする。
 * small は、間に混ぜる小さい絵柄（丸・花びら）にするもの
 */
export function framePieces(width, height, short, frame) {
  const style = SCATTERS[frame];
  // 埋め込みの欄を閉じて大きさが 0 になると間隔も 0 になり、並べ終わらない
  if (style === undefined || short <= 0) return [];
  const { colors } = style;
  const gap = short * style.gap;
  const inset = short * style.inset;
  // sin の小数部分で、散らばって見える決まった値を作る
  const scatter = (n) => (((Math.sin(n * 12.9898) * 43758.5453) % 1) + 1) % 1;
  const between = ([min, max], n) => min + scatter(n) * (max - min);
  const pieces = [];
  const add = (place) => {
    const n = pieces.length + 1;
    const depth = inset + (scatter(n) * 2 - 1) * short * style.jitter;
    pieces.push({
      ...place(depth),
      radius: short * between(style.radius, n + 0.25),
      angle: between(style.tilt, n + 0.5),
      small: n % 3 === 0,
      color: colors[n % colors.length],
    });
  };
  // 大きい絵柄は、間隔を固定すると、最後の 1 つが隅で切れるか隣と重なる。両端に置いて、間を等分する
  const spread = (length) => {
    const count = Math.floor((length - inset * 2) / gap);
    const step = (length - inset * 2) / count;
    return Array.from({ length: count + 1 }, (_, i) => inset + step * i);
  };
  const repeat = (start, end) => {
    const spots = [];
    for (let at = start; at < end; at += gap) spots.push(at);
    return spots;
  };
  const across = style.spread ? spread(width) : repeat(inset, width - inset / 2);
  const down = style.spread
    ? spread(height).slice(1, -1)
    : repeat(inset + gap, height - inset - gap / 2);
  for (const x of across) {
    add((depth) => ({ x, y: depth }));
    add((depth) => ({ x, y: height - depth }));
  }
  for (const y of down) {
    add((depth) => ({ x: depth, y }));
    add((depth) => ({ x: width - depth, y }));
  }
  return pieces;
}

function fillDot(g, radius) {
  g.beginPath();
  g.arc(0, 0, radius, 0, Math.PI * 2);
  g.fill();
}

function drawConfetti(g, radius, small) {
  if (small) fillDot(g, radius * 0.635);
  else g.fillRect(-radius * 0.873, -radius * 0.476, radius * 1.746, radius * 0.952);
}

/** 先に切れ込みのある花びら。根元が原点で、上へ伸びる */
function petal(g, length) {
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(-length * 0.62, -length * 0.35, -length * 0.45, -length, -length * 0.14, -length);
  g.lineTo(0, -length * 0.82);
  g.lineTo(length * 0.14, -length);
  g.bezierCurveTo(length * 0.45, -length, length * 0.62, -length * 0.35, 0, 0);
  g.fill();
}

function drawBlossom(g, radius, small) {
  if (small) {
    g.translate(0, radius * 0.4);
    petal(g, radius * 0.8);
    return;
  }
  for (let i = 0; i < 5; i += 1) {
    petal(g, radius);
    g.rotate((Math.PI * 2) / 5);
  }
  g.fillStyle = '#ffffff';
  fillDot(g, radius * 0.16);
}

function drawSnowflake(g, radius, small) {
  if (small) {
    fillDot(g, radius * 0.28);
    return;
  }
  g.strokeStyle = g.fillStyle;
  g.lineWidth = radius * 0.13;
  g.lineCap = 'round';
  const tip = radius * 0.93;
  for (let i = 0; i < 6; i += 1) {
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, -tip);
    g.moveTo(-radius * 0.26, -radius * 0.8);
    g.lineTo(0, -radius * 0.54);
    g.lineTo(radius * 0.26, -radius * 0.8);
    g.stroke();
    g.rotate(Math.PI / 3);
  }
}

function drawHeart(g, radius, small) {
  const r = small ? radius * 0.55 : radius;
  g.beginPath();
  g.moveTo(0, r * 0.85);
  g.bezierCurveTo(-r * 1.35, -r * 0.1, -r * 0.75, -r * 1.05, 0, -r * 0.4);
  g.bezierCurveTo(r * 0.75, -r * 1.05, r * 1.35, -r * 0.1, 0, r * 0.85);
  g.fill();
}

function drawStar(g, radius, small) {
  if (small) {
    fillDot(g, radius * 0.25);
    return;
  }
  g.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? radius : radius * 0.42;
    const angle = (i * Math.PI) / 5;
    g.lineTo(Math.sin(angle) * r, -Math.cos(angle) * r);
  }
  g.fill();
}

/** 紙の全体に、枠の地と飾りを描く。写真はこの後に重ねる */
export function drawFrame(g, { width, height }, short, frame, colors) {
  g.fillStyle = colors.ground;
  g.fillRect(0, 0, width, height);
  const line = (inset, thickness, color) => {
    g.strokeStyle = color;
    g.lineWidth = Math.max(1, short * thickness);
    const at = short * inset + g.lineWidth / 2;
    g.strokeRect(at, at, width - at * 2, height - at * 2);
  };
  if (!NO_EDGE.has(frame)) line(0, 0.001, EDGE_COLOR);
  if (frame === 'color') line(0.026, 0.005, colors.text);
  if (frame === 'gold') {
    line(0.018, 0.007, GOLD);
    line(0.033, 0.002, GOLD);
  }
  for (const { x, y, angle, radius, small, color } of framePieces(width, height, short, frame)) {
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.fillStyle = color;
    SCATTERS[frame].draw(g, radius, small);
    g.restore();
  }
}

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
