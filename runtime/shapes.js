// 平たい形（ハート・星）を作る処理。360 度（ar360.js）・画像トラッキング（image-tracking.js）・
// 3D の編集画面（scene-editor.js）で同じ形を使う。three.js は呼ぶ側から受け取る（生成ページと編集画面で読み込み方が違うため）

// 輪郭は幅・高さ 1 ほどで描き、押し出した後で幅と高さの大きい方を width に合わせる
function heartOutline(T) {
  const s = new T.Shape();
  s.moveTo(0, -0.5);
  s.bezierCurveTo(-0.1, -0.4, -0.5, -0.12, -0.5, 0.15);
  s.bezierCurveTo(-0.5, 0.38, -0.35, 0.48, -0.25, 0.48);
  s.bezierCurveTo(-0.12, 0.48, -0.03, 0.4, 0, 0.3);
  s.bezierCurveTo(0.03, 0.4, 0.12, 0.48, 0.25, 0.48);
  s.bezierCurveTo(0.35, 0.48, 0.5, 0.38, 0.5, 0.15);
  s.bezierCurveTo(0.5, -0.12, 0.1, -0.4, 0, -0.5);
  return s;
}

// 角が 5 つ。1 つ目の角を真上に置く
function starOutline(T) {
  const s = new T.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 0.5 : 0.21;
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();
  return s;
}

// 膨らんだ側が左・欠けた側が右（☾）。外の円から、右にずらした円の内側を欠く
function crescentOutline(T) {
  const R = 0.5;
  const d = 0.22;
  const r = 0.45;
  // 2 つの円が交わる点（角の先）の、それぞれの円から見た角度
  const x = (d * d + R * R - r * r) / (2 * d);
  const y = Math.sqrt(R * R - x * x);
  const outer = Math.atan2(y, x);
  const inner = Math.atan2(y, x - d);
  const s = new T.Shape();
  s.absarc(0, 0, R, outer, Math.PI * 2 - outer, false);
  s.absarc(d, 0, r, Math.PI * 2 - inner, inner, true);
  return s;
}

// 上が平らな台形（幅の 6 割の平らな面）・下がとがった逆三角
function gemOutline(T) {
  const s = new T.Shape();
  s.moveTo(-0.3, 0.3);
  s.lineTo(0.3, 0.3);
  s.lineTo(0.5, 0.08);
  s.lineTo(0, -0.5);
  s.lineTo(-0.5, 0.08);
  s.closePath();
  return s;
}

const OUTLINES = {
  heart: heartOutline,
  star: starOutline,
  crescent: crescentOutline,
  gem: gemOutline,
};

/** 板を押し出して作る形。360 度では表を体験する人に向ける（faceViewer） */
export const FLAT_SHAPES = Object.keys(OUTLINES);

/**
 * 平たい形の板（表は +Z）。中心を原点に置き、縁の丸みまで含めた幅と高さの大きい方を width にする
 * （幅だけでそろえると、縦に長い三日月がほかの形より大きくなる。決定 201）
 */
export function flatGeometry(T, shape, width) {
  const geometry = new T.ExtrudeGeometry(OUTLINES[shape](T), {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.04,
    bevelSegments: 4,
    curveSegments: 24,
  });
  geometry.center();
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  const k = width / Math.max(box.max.x - box.min.x, box.max.y - box.min.y);
  geometry.scale(k, k, k);
  return geometry;
}

/**
 * 平たい形なら、表（+Z）を体験する人のいる原点へ向ける。厚みのある形は向けない（いままでの見た目を変えない）。
 * 向けないと、自転しない板を横の方角に置いたときに真横から見えて線のように薄くなる。動かすたびに呼び直す
 */
export function faceViewer(shape, holder) {
  if (!FLAT_SHAPES.includes(shape)) return;
  holder.rotation.y = Math.atan2(-holder.position.x, -holder.position.z);
}

/** 光らせた物（glow）の形の発光の強さ。光らせない物は生成ページで 0.15 */
export const GLOW_EMISSIVE = 0.8;

/** 光の輪の直径（m）。大きさの倍率 1 の形（およそ 1 m）の外へ 0.6 m ほどはみ出し、既定の間隔の隣の物に重なりにくい */
const HALO_SIZE = 2.2;

/**
 * 光らせた物の周りの光の輪。自分の色の放射状のグラデーションを、常に人の方を向く板（スプライト）に描く。
 * 加算で重ねると明るい背景で白く飛ぶので、通常の半透明で重ねる。
 * 形の中心に置き、手前の形には隠される（深度は見る・書かない）。ラベルより先に描いて、ラベルを隠さない
 */
export function glowHalo(T, hex, scale) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  const rgb = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)).join(',');
  const gradient = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, `rgba(${rgb},0.6)`);
  gradient.addColorStop(0.35, `rgba(${rgb},0.32)`);
  gradient.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gradient;
  g.fillRect(0, 0, 128, 128);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  const halo = new T.Sprite(
    new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }),
  );
  halo.scale.set(HALO_SIZE * scale, HALO_SIZE * scale, 1);
  halo.renderOrder = -1;
  return halo;
}
