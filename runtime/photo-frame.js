// 撮影ボタンの写真の飾り枠（docs/specs/photo-frame.md）。寸法はどれも、写真の短い辺に対する割合
const SIDE = 0.06;
const INSTANT_BOTTOM = 0.22;
// 白いふちが、白い画面（SNS など）の上でも写真の端だと分かるようにする
const EDGE_COLOR = '#d9d9d9';
// ふちの色や線だけで、白い画面の上でも写真の端が分かる枠
const NO_EDGE = new Set(['none', 'color', 'gold', 'stars', 'halloween', 'seigaiha']);
// 文字のある下のふちで、文字と、その外側の線・絵柄を離す幅
const CAPTION_CLEARANCE = 0.045;
const GOLD = '#b08d3a';
// 青海波。模様を敷く帯の幅と、波 1 つの半径。帯は、文字と離す幅（CAPTION_CLEARANCE）に収める
const WAVE = { band: 0.045, radius: 0.0225, ink: '#1f4e79', paper: '#ffffff' };
// ハロウィンのふちで、かぼちゃの代わりにコウモリを描く色
const BAT = '#c3a2ff';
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
  maple: {
    ...PLACE,
    colors: ['#c8321f', '#ee9a2b', '#dc5325', '#a82a22', '#e8752a'],
    radius: [0.019, 0.023],
    tilt: [0, Math.PI * 2],
    draw: drawMaple,
  },
  halloween: {
    ...PLACE,
    colors: ['#ff8a1f', BAT, '#ff9d33', '#f77f16', BAT],
    radius: [0.019, 0.023],
    tilt: [-0.3, 0.3],
    draw: drawHalloween,
  },
  balloons: {
    ...PLACE,
    colors: ['#ef4b5a', '#ffb61f', '#2f8fe0', '#28ab6b', '#f277a8'],
    radius: [0.02, 0.023],
    tilt: [-0.3, 0.3],
    draw: drawBalloon,
  },
};

const GROUNDS = {
  gold: { ground: '#fffaf0', text: '#5c4413' },
  sakura: { ground: '#fff1f5', text: '#6b2038' },
  snow: { ground: '#dcebf8', text: '#173a5c' },
  hearts: { ground: '#ffeef2', text: '#6b1a33' },
  stars: { ground: '#141b3d', text: '#ffffff' },
  maple: { ground: '#fff5e6', text: '#5e2210' },
  halloween: { ground: '#2a1745', text: '#ffffff' },
  seigaiha: { ground: '#f1f6fb', text: '#17395a' },
  balloons: { ground: '#eef8ff', text: '#17395a' },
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

/** 5 つに裂けたもみじの葉。葉先が上、柄が下 */
function drawMaple(g, radius, small) {
  const r = small ? radius * 0.62 : radius;
  // 葉先と、隣の葉先との間の切れ込みを、上から時計回りに（右半分。左は裏返す）
  const half = [
    [0, -1],
    [0.26, -0.44],
    [0.7, -0.7],
    [0.58, -0.24],
    [0.96, 0.08],
    [0.5, 0.24],
    [0.56, 0.62],
    [0.05, 0.42],
    [0.05, 0.96],
  ];
  g.beginPath();
  for (const [x, y] of half) g.lineTo(x * r, y * r);
  for (const [x, y] of [...half].reverse()) g.lineTo(-x * r, y * r);
  g.fill();
}

function drawPumpkin(g, r) {
  const body = g.fillStyle;
  g.fillStyle = '#6fae4a';
  g.fillRect(-r * 0.1, -r * 0.92, r * 0.2, r * 0.4);
  g.fillStyle = body;
  for (const x of [-0.42, 0.42, 0]) {
    g.beginPath();
    g.ellipse(x * r, r * 0.12, r * 0.46, r * 0.7, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = GROUNDS.halloween.ground;
  g.beginPath();
  for (const x of [-0.34, 0.34]) {
    g.moveTo((x - 0.18) * r, r * 0.08);
    g.lineTo(x * r, -r * 0.24);
    g.lineTo((x + 0.18) * r, r * 0.08);
  }
  g.moveTo(-r * 0.52, r * 0.24);
  g.quadraticCurveTo(0, r * 0.46, r * 0.52, r * 0.24);
  g.quadraticCurveTo(0, r * 0.98, -r * 0.52, r * 0.24);
  g.fill();
}

function drawBat(g, r) {
  const half = [
    [0, -0.22],
    [0.1, -0.24],
    [0.19, -0.48],
    [0.25, -0.12],
    [0.55, -0.5],
    [0.96, -0.24],
    [0.84, 0.3],
    [0.62, 0.1],
    [0.42, 0.34],
    [0.22, 0.18],
    [0, 0.52],
  ];
  g.beginPath();
  for (const [x, y] of half) g.lineTo(x * r, y * r);
  for (const [x, y] of [...half].reverse()) g.lineTo(-x * r, y * r);
  g.fill();
}

function drawHalloween(g, radius, small, color) {
  const r = small ? radius * 0.62 : radius;
  if (color === BAT) drawBat(g, r);
  else drawPumpkin(g, r);
}

function drawBalloon(g, radius, small) {
  const r = small ? radius * 0.68 : radius;
  g.strokeStyle = '#7b8794';
  g.lineWidth = r * 0.07;
  g.beginPath();
  g.moveTo(0, r * 0.45);
  g.quadraticCurveTo(r * 0.2, r * 0.7, 0, r * 0.94);
  g.stroke();
  g.beginPath();
  g.ellipse(0, -r * 0.28, r * 0.58, r * 0.68, 0, 0, Math.PI * 2);
  g.moveTo(-r * 0.15, r * 0.56);
  g.lineTo(0, r * 0.36);
  g.lineTo(r * 0.15, r * 0.56);
  g.fill();
  g.fillStyle = 'rgba(255, 255, 255, 0.6)';
  g.beginPath();
  g.ellipse(-r * 0.22, -r * 0.52, r * 0.1, r * 0.2, 0.5, 0, Math.PI * 2);
  g.fill();
}

/** 青海波（重なる波の円）を、紙の縁の帯に敷く */
function drawWaves(g, width, height, short) {
  const r = short * WAVE.radius;
  const band = short * WAVE.band;
  // 埋め込みの欄を閉じて大きさが 0 になると、並べ終わらない
  if (r <= 0) return;
  g.save();
  g.beginPath();
  g.rect(0, 0, width, height);
  g.rect(band, band, width - band * 2, height - band * 2);
  g.clip('evenodd');
  // 端で波が切れて片寄らないように、横は幅を等分した大きさにする
  const columns = Math.round(width / (r * 2));
  const step = width / columns;
  const rows = Math.ceil(height / (step / 4)) + 1;
  g.strokeStyle = WAVE.ink;
  g.lineWidth = step * 0.07;
  for (let row = 0; row <= rows; row += 1) {
    const y = (row * step) / 4;
    const inner = y - step / 2 > band && y < height - band;
    for (let column = 0; column <= columns; column += 1) {
      const x = (column + (row % 2) / 2) * step;
      if (inner && x - step / 2 > band && x + step / 2 < width - band) continue;
      for (const scale of [1, 0.66, 0.32]) {
        g.fillStyle = WAVE.paper;
        g.beginPath();
        g.arc(x, y, (step / 2) * scale - g.lineWidth / 2, 0, Math.PI * 2);
        if (scale === 1) g.fill();
        g.stroke();
      }
    }
  }
  g.restore();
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
  if (frame === 'seigaiha') {
    drawWaves(g, width, height, short);
    line(0, 0.003, WAVE.ink);
    line(WAVE.band - 0.003, 0.003, WAVE.ink);
  }
  for (const { x, y, angle, radius, small, color } of framePieces(width, height, short, frame)) {
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.fillStyle = color;
    SCATTERS[frame].draw(g, radius, small, color);
    g.restore();
  }
}
