// 撮影ボタンの写真の飾り枠（docs/specs/photo-frame.md）。寸法はどれも、写真の短い辺に対する割合
const SIDE = 0.06;
const INSTANT_BOTTOM = 0.22;
// 白いふちが、白い画面（SNS など）の上でも写真の端だと分かるようにする
const EDGE_COLOR = '#d9d9d9';
// 文字のある下のふちで、文字と、その外側の線・紙吹雪を離す幅
const CAPTION_CLEARANCE = 0.045;
const GOLD = '#b08d3a';
const CONFETTI_COLORS = ['#ff5a5f', '#ffb400', '#2ec4b6', '#3a86ff', '#b15eff'];
const CONFETTI_GAP = 0.045;
// 紙吹雪の中心の、紙の端からの距離と、そのばらつき
const CONFETTI_INSET = 0.028;
const CONFETTI_JITTER = 0.007;

/** 枠の地と、下のふちに入れる文字の色。枠が無ければ、文字の帯の色（LP の開始ボタンの色） */
export function frameColors(frame, lp) {
  if (frame === 'none' || frame === 'color') {
    return { ground: lp.buttonColor, text: lp.buttonTextColor };
  }
  if (frame === 'gold') return { ground: '#fffaf0', text: '#5c4413' };
  return { ground: '#ffffff', text: '#2b2b2b' };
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

/** 紙の縁に沿って散らす紙吹雪。同じ大きさの写真には、いつも同じ並びにする */
export function confettiPieces(width, height, short) {
  // 埋め込みの欄を閉じて大きさが 0 になると間隔も 0 になり、並べ終わらない
  if (short <= 0) return [];
  const gap = short * CONFETTI_GAP;
  const inset = short * CONFETTI_INSET;
  // sin の小数部分で、散らばって見える決まった値を作る
  const scatter = (n) => (((Math.sin(n * 12.9898) * 43758.5453) % 1) + 1) % 1;
  const pieces = [];
  const add = (place) => {
    const n = pieces.length + 1;
    const depth = inset + (scatter(n) * 2 - 1) * short * CONFETTI_JITTER;
    pieces.push({
      ...place(depth),
      angle: scatter(n + 0.5) * Math.PI,
      round: n % 3 === 0,
      color: CONFETTI_COLORS[n % CONFETTI_COLORS.length],
    });
  };
  for (let x = inset; x < width - inset / 2; x += gap) {
    add((depth) => ({ x, y: depth }));
    add((depth) => ({ x, y: height - depth }));
  }
  for (let y = inset + gap; y < height - inset - gap / 2; y += gap) {
    add((depth) => ({ x: depth, y }));
    add((depth) => ({ x: width - depth, y }));
  }
  return pieces;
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
  if (frame === 'white' || frame === 'instant' || frame === 'confetti') line(0, 0.001, EDGE_COLOR);
  if (frame === 'color') line(0.026, 0.005, colors.text);
  if (frame === 'gold') {
    line(0.018, 0.007, GOLD);
    line(0.033, 0.002, GOLD);
  }
  if (frame !== 'confetti') return;
  for (const { x, y, angle, round, color } of confettiPieces(width, height, short)) {
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.fillStyle = color;
    if (round) {
      g.beginPath();
      g.arc(0, 0, short * 0.008, 0, Math.PI * 2);
      g.fill();
    } else {
      g.fillRect(-short * 0.011, -short * 0.006, short * 0.022, short * 0.012);
    }
    g.restore();
  }
}
