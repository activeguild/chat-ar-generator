// 平たい形（ハート・星・三日月・宝石・コイン・花・矢印・魚・鳥）と風船を作る処理。360 度（ar360.js）・画像トラッキング（image-tracking.js）・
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

// コイン: 円（模様は入れず、色とラベルで表す。決定 205）
function coinOutline(T) {
  const s = new T.Shape();
  s.absarc(0, 0, 0.5, 0, Math.PI * 2, false);
  return s;
}

// 丸い花びら 5 枚（1 枚目を真上）。隣の花びらと重なる所の外側の輪郭だけをたどり、1 枚の板にする
function flowerOutline(T) {
  const n = 5;
  const d = 0.3; // 花びらの円の中心までの距離
  const r = 0.2; // 花びらの半径（d + r が外の端）
  const half = Math.PI / n;
  // 隣り合う花びらの円が外側で交わる点の、原点からの距離（2 枚の間の向き上）
  const t = d * Math.cos(half) + Math.sqrt(r * r - (d * Math.sin(half)) ** 2);
  const s = new T.Shape();
  for (let k = 0; k < n; k++) {
    const a = Math.PI / 2 + (k * 2 * Math.PI) / n;
    const cx = Math.cos(a) * d;
    const cy = Math.sin(a) * d;
    const from = Math.atan2(Math.sin(a - half) * t - cy, Math.cos(a - half) * t - cx);
    let to = Math.atan2(Math.sin(a + half) * t - cy, Math.cos(a + half) * t - cx);
    if (to < from) to += Math.PI * 2;
    s.absarc(cx, cy, r, from, to, false);
  }
  return s;
}

// 右を指す（→）。高さの 4 割の太さの軸と、高さいっぱい・幅の 4 割の三角の先
function arrowOutline(T) {
  const s = new T.Shape();
  s.moveTo(-0.5, -0.12);
  s.lineTo(0.1, -0.12);
  s.lineTo(0.1, -0.3);
  s.lineTo(0.5, 0);
  s.lineTo(0.1, 0.3);
  s.lineTo(0.1, 0.12);
  s.lineTo(-0.5, 0.12);
  s.closePath();
  return s;
}

// 右へ泳ぐ魚。とがった口が右、開いた尾びれが左
function fishOutline(T) {
  const s = new T.Shape();
  s.moveTo(0.5, 0);
  s.bezierCurveTo(0.36, 0.22, 0.02, 0.4, -0.2, 0.08);
  s.bezierCurveTo(-0.3, 0.14, -0.4, 0.24, -0.5, 0.28);
  s.bezierCurveTo(-0.42, 0.1, -0.42, -0.1, -0.5, -0.28);
  s.bezierCurveTo(-0.4, -0.24, -0.3, -0.14, -0.2, -0.08);
  s.bezierCurveTo(0.02, -0.4, 0.36, -0.22, 0.5, 0);
  return s;
}

// 右へ飛ぶ鳥。くちばしが右、上げた翼が背中の上、切れ込みのある尾が左
function birdOutline(T) {
  const s = new T.Shape();
  s.moveTo(0.5, 0.02);
  s.lineTo(0.4, 0.08);
  s.bezierCurveTo(0.37, 0.2, 0.22, 0.2, 0.16, 0.1);
  s.bezierCurveTo(0.1, 0.28, -0.04, 0.42, -0.22, 0.46);
  s.bezierCurveTo(-0.2, 0.3, -0.2, 0.18, -0.14, 0.04);
  s.lineTo(-0.5, 0.08);
  s.lineTo(-0.42, -0.04);
  s.lineTo(-0.48, -0.14);
  s.bezierCurveTo(-0.3, -0.12, -0.2, -0.24, 0.02, -0.24);
  s.bezierCurveTo(0.22, -0.24, 0.36, -0.12, 0.4, -0.02);
  s.closePath();
  return s;
}

const OUTLINES = {
  heart: heartOutline,
  star: starOutline,
  crescent: crescentOutline,
  gem: gemOutline,
  coin: coinOutline,
  flower: flowerOutline,
  arrow: arrowOutline,
  fish: fishOutline,
  bird: birdOutline,
};

// 目の中心（輪郭と同じ座標）
const EYES = { fish: { x: 0.26, y: 0.05 }, bird: { x: 0.28, y: 0.08 } };
const EYE_RADIUS = 0.045;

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
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  const middle = box.getCenter(new T.Vector3());
  const size = box.getSize(new T.Vector3());
  const k = width / Math.max(size.x, size.y);
  geometry.center();
  geometry.scale(k, k, k);
  const eye = EYES[shape];
  if (eye) {
    geometry.userData.eye = {
      x: (eye.x - middle.x) * k,
      y: (eye.y - middle.y) * k,
      radius: EYE_RADIUS * k,
      depth: size.z * k,
    };
  }
  return geometry;
}

// 風船の輪郭（縦の軸からの太さ x・高さ y）。上の端が 0.5、ひもの下の端が -0.7
const BALLOON_TOP = 0.5;
const BALLOON_BOTTOM = -0.7;
const KNOT_BOTTOM = -0.32;
const STRING_RADIUS = 0.01;
const STRING_WAVE = 0.045;
const STRING_STEPS = 24;

/**
 * 風船（docs/specs/balloon-shape.md）。丸い風船・結び目・ひもを、続けて 1 つの立体にする。
 * 全体の高さを height、ひもの下の端を y = bottom にする
 */
export function balloonGeometry(T, height, bottom) {
  const point = (x, y) => new T.Vector2(x, y);
  // LatheGeometry は輪郭を下から上へ並べると、面が外を向く
  const profile = [point(0, BALLOON_BOTTOM)];
  for (let i = 0; i <= STRING_STEPS; i++) {
    const y = BALLOON_BOTTOM + ((KNOT_BOTTOM - BALLOON_BOTTOM) * i) / STRING_STEPS;
    profile.push(point(STRING_RADIUS, y));
  }
  profile.push(point(0.06, KNOT_BOTTOM));
  const lower = [point(0.035, -0.27), point(0.12, -0.2), point(0.32, -0.04), point(0.32, 0.18)];
  const upper = [
    point(0.32, 0.18),
    point(0.32, 0.37),
    point(0.18, BALLOON_TOP),
    point(0, BALLOON_TOP),
  ];
  profile.push(...new T.CubicBezierCurve(...lower).getPoints(16));
  profile.push(...new T.CubicBezierCurve(...upper).getPoints(16).slice(1));
  const geometry = new T.LatheGeometry(profile, 32);
  // ひもだけをらせんに波打たせる（どの方角からも波打って見える）。結び目の所では 0 から始め、離れないようにする
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const down = (KNOT_BOTTOM - position.getY(i)) / (KNOT_BOTTOM - BALLOON_BOTTOM);
    if (down <= 0) continue;
    const angle = down * Math.PI * 2.5;
    const wave = STRING_WAVE * Math.min(1, down * 4);
    position.setX(i, position.getX(i) + Math.sin(angle) * wave);
    position.setZ(i, position.getZ(i) + Math.cos(angle) * wave);
  }
  const k = height / (BALLOON_TOP - BALLOON_BOTTOM);
  geometry.scale(k, k, k);
  geometry.translate(0, bottom - BALLOON_BOTTOM * k, 0);
  return geometry;
}

/**
 * 目のある形（魚・鳥）の mesh に目を足し、足した目を返す（無い形は null）。
 * 陰影だけの目は、白い物を光らせると飛んで見えなくなるので、光の影響を受けない、体と対比する色で塗る。
 * 板を貫く短い円柱の両端を面から少し出し、表と裏の両方から見せる
 */
export function addEye(T, mesh, hex) {
  const eye = mesh.geometry.userData.eye;
  if (!eye) return null;
  const { r, g, b } = new T.Color(hex);
  // 相対輝度が 0.18 で、黒と白のどちらとも対比が同じになる
  const bright = 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18;
  const dot = new T.Mesh(
    new T.CylinderGeometry(eye.radius, eye.radius, eye.depth + eye.radius * 0.3, 24),
    new T.MeshBasicMaterial({ color: bright ? 0x1a1a1a : 0xffffff }),
  );
  dot.rotation.x = Math.PI / 2;
  dot.position.set(eye.x, eye.y, 0);
  // 押した判定は体に任せる（当たった mesh の印から、どの物かを引くため）
  dot.raycast = () => {};
  mesh.add(dot);
  return dot;
}

/**
 * 平たい形なら、表（+Z）を体験する人のいる原点へ向ける。厚みのある形は向けない（いままでの見た目を変えない）。
 * 向けないと、自転しない板を横の方角に置いたときに真横から見えて線のように薄くなる。動かすたびに呼び直す
 */
export function faceViewer(shape, holder) {
  if (!FLAT_SHAPES.includes(shape)) return;
  holder.rotation.y = Math.atan2(-holder.position.x, -holder.position.z);
}

/**
 * 360 度の自転を dt 秒ぶん進める。boost は見つけたときに足す速さ（ラジアン/秒）。
 * 風船は横の軸でも回すと逆さになるので、縦の軸だけで回す
 */
export function spinShape(shape, mesh, dt, boost) {
  mesh.rotation.y += dt * (0.6 + boost);
  if (shape !== 'balloon') mesh.rotation.x += dt * 0.25;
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
