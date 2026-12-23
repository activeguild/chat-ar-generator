// 平たい形（ハート・星・三日月・宝石・コイン・花・矢印・魚・鳥）と風船・プレゼント箱・クリスマスツリー・だるま・ケーキを作る処理。360 度（ar360.js）・画像トラッキング（image-tracking.js）・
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

// プレゼント箱の寸法。高さ 1・底 -0.5 で作り、後で伸び縮みさせる
const GIFT_BOTTOM = -0.5;
const GIFT_TOP = 0.5;
const GIFT_BOX_TOP = 0.08;
const GIFT_LID_TOP = 0.26;
const GIFT_BOX_WIDTH = 0.7;
const GIFT_LID_WIDTH = 0.8;
const RIBBON_WIDTH = 0.15;
const RIBBON_THICKNESS = 0.012;
// 体の色と対比する方を addTrim が選ぶ（先がふだんの色、後が明るい体のときの色）
const RIBBON_COLORS = [0xffffff, 0xd7263d];

/** 複数の形を 1 つの形にまとめる（three.js の本体に無い。生成ページには追加のモジュールを入れないため自前で持つ） */
function mergeGeometries(T, parts) {
  const position = [];
  const normal = [];
  const index = [];
  for (const part of parts) {
    const offset = position.length / 3;
    for (const v of part.getAttribute('position').array) position.push(v);
    for (const v of part.getAttribute('normal').array) normal.push(v);
    // 押し出した形（ExtrudeGeometry）は番号の表を持たず、頂点が並んだ順に三角になる
    const order = part.index?.array ?? Array(part.getAttribute('position').count).keys();
    for (const i of order) index.push(i + offset);
    part.dispose();
  }
  const merged = new T.BufferGeometry();
  merged.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  merged.setAttribute('normal', new T.Float32BufferAttribute(normal, 3));
  merged.setIndex(index);
  return merged;
}

/** 上から見て w × d、高さが bottom から top までの箱 */
function slab(T, w, d, bottom, top) {
  return new T.BoxGeometry(w, top - bottom, d).translate(0, (top + bottom) / 2, 0);
}

/** ふたの上のちょう結び。四方に輪を出し、どの方角から見てもちょう結びに見せる */
function bowGeometry(T) {
  const loops = [0, 1, 2, 3].map((i) =>
    new T.TorusGeometry(0.1, 0.03, 10, 28)
      .scale(1.35, 0.85, 1.7)
      .translate(0.16, 0, 0)
      .rotateZ(0.45)
      .rotateY((i * Math.PI) / 2),
  );
  const knot = new T.SphereGeometry(0.065, 16, 12).translate(0, 0.02, 0);
  const bow = mergeGeometries(T, [...loops, knot]);
  bow.computeBoundingBox();
  return bow.translate(0, GIFT_TOP - bow.boundingBox.max.y, 0);
}

/**
 * プレゼント箱（docs/specs/gift-shape.md）。返すのは箱とふたで、色の違うリボンは userData.trims に入れ、addAccents が足す。
 * ちょう結びまでの全体の高さを height、箱の底を y = bottom にする
 */
export function giftGeometry(T, height, bottom) {
  const out = RIBBON_THICKNESS * 2;
  // リボンは箱の面の外に出す（同じ面に重ねるとちらつく）。底も同じで、リボンの下の端を全体の底にする
  const floor = GIFT_BOTTOM + RIBBON_THICKNESS;
  const box = mergeGeometries(T, [
    slab(T, GIFT_BOX_WIDTH, GIFT_BOX_WIDTH, floor, GIFT_BOX_TOP),
    slab(T, GIFT_LID_WIDTH, GIFT_LID_WIDTH, GIFT_BOX_TOP, GIFT_LID_TOP),
  ]);
  const lidRibbon = [GIFT_BOX_TOP - RIBBON_THICKNESS, GIFT_LID_TOP + RIBBON_THICKNESS];
  const ribbon = mergeGeometries(T, [
    slab(T, RIBBON_WIDTH, GIFT_BOX_WIDTH + out, GIFT_BOTTOM, GIFT_BOX_TOP),
    slab(T, GIFT_BOX_WIDTH + out, RIBBON_WIDTH, GIFT_BOTTOM, GIFT_BOX_TOP),
    slab(T, RIBBON_WIDTH, GIFT_LID_WIDTH + out, ...lidRibbon),
    slab(T, GIFT_LID_WIDTH + out, RIBBON_WIDTH, ...lidRibbon),
    bowGeometry(T),
  ]);
  const k = height / (GIFT_TOP - GIFT_BOTTOM);
  for (const geometry of [box, ribbon]) {
    geometry.scale(k, k, k).translate(0, bottom - GIFT_BOTTOM * k, 0);
  }
  box.userData.trims = [{ geometry: ribbon, colors: RIBBON_COLORS }];
  return box;
}

// クリスマスツリーの寸法。高さ 1・底 -0.5 で作り、後で伸び縮みさせる
const TREE_BOTTOM = -0.5;
const TREE_TOP = 0.5;
const POT_TOP = -0.36;
// 枝葉の段（下から）。rim は縁の半径、balls は縁に下げる飾り玉の数
const TREE_TIERS = [
  { rim: 0.36, bottom: -0.3, top: 0.12, balls: 8 },
  { rim: 0.28, bottom: -0.07, top: 0.28, balls: 7 },
  { rim: 0.19, bottom: 0.13, top: 0.41, balls: 5 },
];
const BALL_RADIUS = 0.034;
const TREE_STAR_WIDTH = 0.22;
const TREE_TRIM_COLORS = [0xffc83d, 0xd7263d];

/** ツリーのてっぺんの星。3 枚を 60 度ずつ回して重ね、どの方角からも星に見せる */
function treeStarGeometry(T) {
  const star = mergeGeometries(
    T,
    [0, 1, 2].map((i) =>
      flatGeometry(T, 'star', TREE_STAR_WIDTH)
        .scale(1, 1, 0.5)
        .rotateY((i * Math.PI) / 3),
    ),
  );
  star.computeBoundingBox();
  return star.translate(0, TREE_TOP - star.boundingBox.max.y, 0);
}

/**
 * クリスマスツリー（docs/specs/christmas-tree-shape.md）。返すのは枝葉で、色の違う星・飾り玉・鉢は userData.trims に入れ、addAccents が足す。
 * 星の上の端から鉢の底までの全体の高さを height、鉢の底を y = bottom にする
 */
export function christmasTreeGeometry(T, height, bottom) {
  const leaves = mergeGeometries(
    T,
    TREE_TIERS.map((t) =>
      new T.ConeGeometry(t.rim, t.top - t.bottom, 40).translate(0, (t.top + t.bottom) / 2, 0),
    ),
  );
  const balls = TREE_TIERS.flatMap((t, tier) =>
    Array.from({ length: t.balls }, (_, i) =>
      new T.SphereGeometry(BALL_RADIUS, 14, 10)
        .translate(0, t.bottom, t.rim)
        // 段ごとに半分ずらし、上下の飾り玉が縦に並ばないようにする
        .rotateY(((i + tier / 2) * Math.PI * 2) / t.balls),
    ),
  );
  const pot = new T.CylinderGeometry(0.15, 0.11, POT_TOP - TREE_BOTTOM, 32);
  const [lowest] = TREE_TIERS;
  const trunk = new T.CylinderGeometry(0.05, 0.05, lowest.bottom - POT_TOP + 0.02, 16);
  const trim = mergeGeometries(T, [
    treeStarGeometry(T),
    ...balls,
    pot.translate(0, (POT_TOP + TREE_BOTTOM) / 2, 0),
    trunk.translate(0, (lowest.bottom + POT_TOP) / 2, 0),
  ]);
  const k = height / (TREE_TOP - TREE_BOTTOM);
  for (const geometry of [leaves, trim]) {
    geometry.scale(k, k, k).translate(0, bottom - TREE_BOTTOM * k, 0);
  }
  leaves.userData.trims = [{ geometry: trim, colors: TREE_TRIM_COLORS }];
  return leaves;
}

// だるまの寸法。高さ 1・底 -0.5 で作り、後で伸び縮みさせる
const DARUMA_HALF = 0.5;
const DARUMA_WAIST = -0.08; // いちばん太い所の高さ
const DARUMA_RADIUS = 0.46;
const DARUMA_BASE = 0.24; // 面に着く平らな底の半径
const DARUMA_FACE = { x: 0, y: 0.13, w: 0.3, h: 0.21 };
const DARUMA_EYE = { x: 0.125, y: 0.13, r: 0.078 };
// 正面から見て右半分の線（左は鏡写し）。width は真ん中の太さ
const DARUMA_INK = [
  {
    width: 0.042,
    path: [
      [0.04, 0.225],
      [0.09, 0.262],
      [0.16, 0.262],
      [0.225, 0.215],
    ],
  }, // 眉
  {
    width: 0.034,
    path: [
      [0.05, 0.035],
      [0.11, 0.018],
      [0.17, 0.02],
      [0.215, 0.055],
    ],
  }, // ひげ（上）
  {
    width: 0.022,
    path: [
      [0.035, 0.012],
      [0.075, -0.016],
      [0.13, -0.022],
    ],
  }, // ひげ（下）
  {
    width: 0.012,
    path: [
      [0.01, 0.07],
      [0.026, 0.066],
      [0.042, 0.07],
    ],
  }, // 鼻
];
const DARUMA_MOUTH = {
  width: 0.016,
  path: [
    [-0.045, 0.012],
    [0, -0.002],
    [0.045, 0.012],
  ],
};
const DARUMA_BELLY = [
  {
    width: 0.024,
    path: [
      [0.06, -0.13],
      [0.085, -0.24],
      [0.07, -0.36],
    ],
  },
  {
    width: 0.024,
    path: [
      [0.13, -0.13],
      [0.165, -0.24],
      [0.145, -0.36],
    ],
  },
  {
    width: 0.024,
    path: [
      [0.205, -0.12],
      [0.25, -0.23],
      [0.225, -0.35],
    ],
  },
];
const FACE_COLORS = [0xfff1dc];
const INK_COLORS = [0x1a1a1a];
const DARUMA_TRIM_COLORS = [0xffc83d, 0xd7263d];
// 体の面からの浮き。顔の上に線を重ねるので、同じ面にならないよう段を付ける。縁は面の下へ沈め、斜めから見てもすき間を見せない
const FACE_LIFT = 0.008;
const LINE_LIFT = 0.016;
const SUNK = -0.006;
const SKIRT = 0.006;
const CAP_STEPS = 6;
const LINE_ACROSS = 5; // 線の太さの向きに並べる点の数（沈めた縁・線の縁・中心・線の縁・沈めた縁）

/** だるまの体の、高さ y での太さ。底は平らな円まで、頭は 1 点まで丸くすぼまる */
function darumaRadius(y) {
  const top = y > DARUMA_WAIST;
  const t = (y - DARUMA_WAIST) / (top ? DARUMA_HALF - DARUMA_WAIST : DARUMA_HALF + DARUMA_WAIST);
  const round = Math.sqrt(Math.max(0, 1 - Math.abs(t) ** (top ? 2.3 : 3.6)));
  return top ? DARUMA_RADIUS * round : DARUMA_BASE + (DARUMA_RADIUS - DARUMA_BASE) * round;
}

/** 正面から見て (x, y) にある、だるまの体の面の点と向き。lift だけ面から浮かせる */
function onDaruma(T, x, y, lift) {
  const step = 0.001;
  const r = darumaRadius(y);
  const slope = (darumaRadius(y + step) - darumaRadius(y - step)) / (step * 2);
  const z = Math.sqrt(Math.max(0, r * r - x * x));
  const normal = new T.Vector3(x, -r * slope, z).normalize();
  return { point: new T.Vector3(x, y, z).addScaledVector(normal, lift), normal };
}

/** 横の並びを cols 個ずつ持つ点の列（正面から見て、横の並びが左回り・次の並びが外側）を、面にする */
function gridGeometry(T, points, cols) {
  const geometry = new T.BufferGeometry();
  const flat = (key) =>
    new T.Float32BufferAttribute(
      points.flatMap((p) => p[key].toArray()),
      3,
    );
  geometry.setAttribute('position', flat('point'));
  geometry.setAttribute('normal', flat('normal'));
  const index = [];
  for (let i = 0; i + cols < points.length; i++) {
    if (i % cols === cols - 1) continue;
    index.push(i, i + cols, i + cols + 1, i, i + cols + 1, i + 1);
  }
  geometry.setIndex(index);
  return geometry;
}

/** だるまの体に貼る、だ円の板（顔・ひとみ） */
function darumaDisc(T, { x, y, w, h }, lift) {
  const rings = 8;
  const around = 48;
  const points = [];
  for (let ring = 0; ring <= rings + 1; ring++) {
    const edge = ring > rings;
    const k = Math.min(1, ring / rings);
    const skirt = edge ? SKIRT : 0;
    for (let i = 0; i <= around; i++) {
      const a = (i / around) * Math.PI * 2;
      const px = x + Math.cos(a) * (w * k + skirt);
      const py = y + Math.sin(a) * (h * k + skirt);
      points.push(onDaruma(T, px, py, edge ? SUNK : lift));
    }
  }
  return gridGeometry(T, points, around + 1);
}

/**
 * だるまの体に描く線。path は通る点（正面から見た x・y）、width は真ん中の太さ。closed なら輪。
 * 開いた線は両端を筆のように少し細くし、半円のふたを付ける（ふたが無いと、縁の面が斜めに切れて端が欠けて見える）
 */
function darumaLine(T, path, width, closed = false) {
  const curve = new T.CatmullRomCurve3(
    path.map(([x, y]) => new T.Vector3(x, y, 0)),
    closed,
  );
  const steps = closed ? 64 : 24;
  const points = [];
  // t の所に、線を横切る 1 列を足す。cap は端から外へ回り込む角度（-90 度が始まりの先、0 が線の中、90 度が終わりの先）
  const addRow = (t, cap) => {
    const p = curve.getPoint(t);
    const along = curve.getTangent(t);
    const half = (width / 2) * (closed ? 1 : 0.65 + 0.35 * Math.sin(t * Math.PI));
    for (const side of [-half - SKIRT, -half, 0, half, half + SKIRT]) {
      const sunk = Math.abs(side) > half;
      const across = side * Math.cos(cap);
      const out = (sunk ? half + SKIRT : half) * Math.sin(cap);
      points.push(
        onDaruma(
          T,
          p.x + along.x * out - along.y * across,
          p.y + along.y * out + along.x * across,
          sunk ? SUNK : LINE_LIFT,
        ),
      );
    }
  };
  const caps = closed ? [] : Array.from({ length: CAP_STEPS }, (_, i) => (i + 1) / CAP_STEPS);
  for (const k of [...caps].reverse()) addRow(0, (-k * Math.PI) / 2);
  // 輪の最後の列は、最初の列と同じ点にする（曲線の向きは始点と終点でわずかに違い、継ぎ目から下の面が透ける）
  for (let i = 0; i <= steps; i++) addRow((closed ? i % steps : i) / steps, 0);
  for (const k of caps) addRow(1, (k * Math.PI) / 2);
  return gridGeometry(T, points, LINE_ACROSS);
}

/** 左右対称の線を 2 本ずつ */
function mirroredLines(T, lines) {
  return lines.flatMap(({ path, width }) => [
    darumaLine(T, path, width),
    darumaLine(
      T,
      path.map(([x, y]) => [-x, y]),
      width,
    ),
  ]);
}

/** だ円の周りの点 */
function ellipsePath({ x, y, w, h }) {
  return Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2;
    return [x + Math.cos(a) * w, y + Math.sin(a) * h];
  });
}

/**
 * だるま（docs/specs/daruma-shape.md）。返すのは体で、顔・墨の線・模様は userData.trims に入れ、addAccents が足す。顔は +Z。
 * 全体の高さを height、底を y = bottom にする
 */
export function darumaGeometry(T, height, bottom) {
  const steps = 48;
  const body = new T.LatheGeometry(
    [
      new T.Vector2(0, -DARUMA_HALF),
      // 上下の端に点を寄せ、丸みを滑らかにする
      ...Array.from({ length: steps + 1 }, (_, i) => {
        const y = -DARUMA_HALF * Math.cos((i / steps) * Math.PI);
        return new T.Vector2(darumaRadius(y), y);
      }),
    ],
    64,
  );
  const { x: eyeX, y: eyeY, r: eyeR } = DARUMA_EYE;
  const eyes = [eyeX, -eyeX].flatMap((x) => [
    darumaLine(T, ellipsePath({ x, y: eyeY, w: eyeR, h: eyeR }), 0.02, true),
    darumaDisc(T, { x, y: eyeY, w: eyeR / 2, h: eyeR / 2 }, LINE_LIFT),
  ]);
  const ink = mergeGeometries(T, [
    ...eyes,
    ...mirroredLines(T, DARUMA_INK),
    darumaLine(T, DARUMA_MOUTH.path, DARUMA_MOUTH.width),
  ]);
  const trim = mergeGeometries(T, [
    darumaLine(T, ellipsePath(DARUMA_FACE), 0.026, true),
    ...mirroredLines(T, DARUMA_BELLY),
  ]);
  const face = darumaDisc(T, DARUMA_FACE, FACE_LIFT);
  const k = height / (DARUMA_HALF * 2);
  for (const geometry of [body, face, ink, trim]) {
    geometry.scale(k, k, k).translate(0, bottom + DARUMA_HALF * k, 0);
  }
  body.userData.trims = [
    { geometry: trim, colors: DARUMA_TRIM_COLORS },
    { geometry: face, colors: FACE_COLORS },
    { geometry: ink, colors: INK_COLORS },
  ];
  return body;
}

// ケーキの寸法。高さ 1・底 -0.5 で作り、後で伸び縮みさせる
const CAKE_BOTTOM = -0.5;
const CAKE_TOP = 0.5;
const PLATE_TOP = -0.465;
// 段（下から）。r は半径、drips は縁から垂れるクリームの数、pearls は根元に並ぶクリームの粒の数
const CAKE_TIERS = [
  { r: 0.44, bottom: PLATE_TOP, top: -0.14, drips: 16, pearls: 30 },
  { r: 0.27, bottom: -0.14, top: 0.13, drips: 10, pearls: 20 },
];
const ICING = 0.025; // クリームの厚み
const DRIP_RADIUS = 0.034;
const PEARL_RADIUS = 0.03;
const BERRIES = 8;
const BERRY = { ring: 0.375, radius: 0.052 };
const CANDLES = 5;
const CANDLE = { ring: 0.15, radius: 0.018, top: 0.37 };
// 白いクリーム。体が白・黄など明るいときはチョコレート
const ICING_COLORS = [0xffffff, 0x5a2e1a];
const BERRY_COLORS = [0xd7263d];
const FLAME_COLORS = [0xffc83d];

/** 縦の軸の周りに count 個、中心から ring の所へ等間隔に並べる。turn は並びをずらす量（1 で 1 個ぶん） */
function ringOf(count, ring, make, turn = 0) {
  return Array.from({ length: count }, (_, i) =>
    make(i)
      .translate(0, 0, ring)
      .rotateY(((i + turn) * Math.PI * 2) / count),
  );
}

/** 段の上に載るクリーム（丸みのあるふたと、縁から垂れるしずく）と、根元に並ぶ粒 */
function icingParts(T, { r, bottom, top, drips, pearls }) {
  const lid = new T.LatheGeometry(
    [
      new T.Vector2(r - 0.01, top - ICING),
      new T.Vector2(r + ICING * 0.8, top - ICING),
      new T.Vector2(r + ICING, top - ICING * 0.4),
      new T.Vector2(r + ICING * 0.7, top + ICING * 0.5),
      new T.Vector2(r, top + ICING),
      new T.Vector2(0, top + ICING),
    ],
    48,
  );
  const drip = (i) => {
    // 長さをそろえないと、垂れたクリームに見える
    const length = [0.07, 0.12, 0.05, 0.1][i % 4];
    return new T.CapsuleGeometry(DRIP_RADIUS, length, 3, 10).translate(0, top - length / 2, 0);
  };
  const pearl = () =>
    new T.SphereGeometry(PEARL_RADIUS, 8, 6).translate(0, bottom + PEARL_RADIUS * 0.8, 0);
  return [lid, ...ringOf(drips, r - 0.008, drip), ...ringOf(pearls, r + 0.01, pearl)];
}

/** いちご。先のとがった方を上にする */
function berryGeometry(T, bottom) {
  const { radius } = BERRY;
  const outline = new T.CubicBezierCurve(
    new T.Vector2(0, 0),
    new T.Vector2(radius * 1.5, 0),
    new T.Vector2(radius * 1.1, radius * 1.5),
    new T.Vector2(0, radius * 2.2),
  );
  return new T.LatheGeometry(outline.getPoints(8), 12).translate(0, bottom, 0);
}

/** ろうそくの火。下が丸く、上がとがったしずくの形 */
function flameGeometry(T) {
  const outline = new T.CubicBezierCurve(
    new T.Vector2(0, CANDLE.top),
    new T.Vector2(0.06, CANDLE.top),
    new T.Vector2(0.03, CANDLE.top + 0.07),
    new T.Vector2(0, CAKE_TOP),
  );
  return new T.LatheGeometry(outline.getPoints(8), 10);
}

/**
 * ろうそくといちごの付いた 2 段のケーキ（docs/specs/cake-shape.md）。返すのは生地とろうそくで、クリームと皿・いちご・火は
 * userData.trims に入れ、addAccents が足す。火の先から皿の底までの全体の高さを height、皿の底を y = bottom にする
 */
export function cakeGeometry(T, height, bottom) {
  const [lower, upper] = CAKE_TIERS;
  const cylinder = (r, from, to, sides) =>
    new T.CylinderGeometry(r, r, to - from, sides).translate(0, (from + to) / 2, 0);
  const cake = mergeGeometries(T, [
    ...CAKE_TIERS.map((t) => cylinder(t.r, t.bottom, t.top, 48)),
    ...ringOf(CANDLES, CANDLE.ring, () =>
      cylinder(CANDLE.radius, upper.top, CANDLE.top + 0.01, 12),
    ),
  ]);
  const icing = mergeGeometries(T, [
    new T.CylinderGeometry(0.5, 0.46, PLATE_TOP - CAKE_BOTTOM, 48).translate(
      0,
      (PLATE_TOP + CAKE_BOTTOM) / 2,
      0,
    ),
    ...CAKE_TIERS.flatMap((t) => icingParts(T, t)),
  ]);
  const berries = mergeGeometries(
    T,
    ringOf(BERRIES, BERRY.ring, () => berryGeometry(T, lower.top + ICING * 0.8), 0.5),
  );
  const flames = mergeGeometries(
    T,
    ringOf(CANDLES, CANDLE.ring, () => flameGeometry(T)),
  );
  const k = height / (CAKE_TOP - CAKE_BOTTOM);
  for (const geometry of [cake, icing, berries, flames]) {
    geometry.scale(k, k, k).translate(0, bottom - CAKE_BOTTOM * k, 0);
  }
  cake.userData.trims = [
    { geometry: icing, colors: ICING_COLORS },
    { geometry: berries, colors: BERRY_COLORS },
    { geometry: flames, colors: FLAME_COLORS },
  ];
  return cake;
}

/**
 * 体と別の色の部分のある形の mesh に、その部分（魚・鳥の目、プレゼント箱のリボン、クリスマスツリーの飾り、だるまの顔と模様、ケーキのクリーム・いちご・火）を足し、足した mesh の一覧を返す。
 * hex は体の色で、対比する色をここで選ぶ
 */
export function addAccents(T, mesh, hex) {
  const { eye, trims = [] } = mesh.geometry.userData;
  if (eye) return [addEye(T, mesh, hex, eye)];
  return trims.map((trim) => addTrim(T, mesh, hex, trim));
}

/**
 * 陰影だけの目は、白い物を光らせると飛んで見えなくなるので、光の影響を受けない、体と対比する色で塗る。
 * 板を貫く短い円柱の両端を面から少し出し、表と裏の両方から見せる
 */
function addEye(T, mesh, hex, eye) {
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

// 形の面の明るさ（照明 + 発光）のいちばん暗い所と明るい所。陰の側面でふだんの発光、上の面で光らせた物の選択中
const DIMMEST = 0.5;
const BRIGHTEST = 2.27;

/** 2 つの色を同じ明るさで照らしたときの、画面での対比（色の成分は 1 で頭打ちになる） */
function litContrast(T, a, b, strength) {
  const [x, y] = [a, b].map((hex) => {
    const { r, g, b: blue } = new T.Color(hex).multiplyScalar(strength);
    return 0.2126 * Math.min(1, r) + 0.7152 * Math.min(1, g) + 0.0722 * Math.min(1, blue) + 0.05;
  });
  return Math.max(x, y) / Math.min(x, y);
}

/** 色の候補（先がふだんの色）のうち、暗い所でも明るい所でも体と見分けられるもので、リボン・飾りを足す。質感は体（生成ページの形の材質）とそろえる */
function addTrim(T, mesh, hex, { geometry, colors }) {
  const contrast = (c) =>
    Math.min(litContrast(T, hex, c, DIMMEST), litContrast(T, hex, c, BRIGHTEST));
  const color = colors.reduce((best, c) => (contrast(c) > contrast(best) ? c : best));
  const trim = new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({
      color,
      roughness: 0.35,
      metalness: 0.1,
      emissive: color,
    }),
  );
  // 体の発光は光らせる・見つめている・選択中で変わる。体だけが明るくなるとリボン・飾りとの差が消えるので、いつもそろえる
  trim.onBeforeRender = () => {
    trim.material.emissiveIntensity = mesh.material.emissiveIntensity;
  };
  // ちょう結びや星は体の外に出ているので、押した判定を体に読み替える（当たった mesh の印から、どの物かを引くため）
  trim.raycast = (raycaster, intersects) => {
    const hits = [];
    T.Mesh.prototype.raycast.call(trim, raycaster, hits);
    for (const hit of hits) intersects.push({ ...hit, object: mesh });
  };
  mesh.add(trim);
  return trim;
}

// 表（+Z）のある形。だるまは立体だが、顔が前にしか無い
const FRONT_SHAPES = [...FLAT_SHAPES, 'daruma'];

/**
 * 表のある形なら、表（+Z）を体験する人のいる原点へ向ける。ほかの形は向けない（いままでの見た目を変えない）。
 * 向けないと、自転しない板を横の方角に置いたときに真横から見えて線のように薄くなる。動かすたびに呼び直す
 */
export function faceViewer(shape, holder) {
  if (!FRONT_SHAPES.includes(shape)) return;
  holder.rotation.y = Math.atan2(-holder.position.x, -holder.position.z);
}

// 上下のある形。横の軸でも回すと逆さになる
const UPRIGHT_SHAPES = ['balloon', 'gift', 'christmasTree', 'daruma', 'cake'];

/**
 * 360 度の自転を dt 秒ぶん進める。boost は見つけたときに足す速さ（ラジアン/秒）。
 * 上下のある形は、縦の軸だけで回す
 */
export function spinShape(shape, mesh, dt, boost) {
  mesh.rotation.y += dt * (0.6 + boost);
  if (!UPRIGHT_SHAPES.includes(shape)) mesh.rotation.x += dt * 0.25;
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
