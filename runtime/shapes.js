// 平たい形（ハート・星・三日月・宝石・コイン・花・矢印・魚・鳥）と風船・プレゼント箱・クリスマスツリー・だるま・ケーキ・宝箱・雪だるま・優勝カップ・家・車を作る処理。360 度（ar360.js）・画像トラッキング（image-tracking.js）・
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

// 宝箱の寸法。底 -0.5 で作り、後で高さに合わせて伸び縮みさせる
const CHEST_BOTTOM = -0.5;
const CHEST = { w: 0.96, d: 0.62, h: 0.42, wall: 0.05 };
const CHEST_RIM = CHEST_BOTTOM + CHEST.h; // 箱の縁の高さ
const LID = { rise: 0.24, open: (50 * Math.PI) / 180 }; // ふたのふくらみと、後ろへ開く角度
const BAND = { width: 0.08, lift: 0.014, x: 0.23 }; // 金具の帯の幅・面からの浮き・左右の帯の位置
const COINS = 46;
const COIN = { radius: 0.062, thickness: 0.02 };
const PILE = 0.1; // 金貨の山の、真ん中の盛り上がり
// 金の金具。箱が黄・白など明るいときはこげ茶
const CHEST_METAL_COLORS = [0xffc83d, 0x5a2e1a];
// 金具の金より濃くする。同じ色だと、光らせたときに陰影が消えて、縁と金貨の山が 1 枚につながって見える
const COIN_COLORS = [0xf5a010];
const GEM_COLORS = [0xd7263d];

/**
 * 宝箱のふたの、left から right までの、横から見て半分の楕円の板。outer はふたの面からの浮き。
 * wall を渡すと、その厚みを残して中を抜く。省くと、中の詰まった側板になる
 */
function lidArch(T, left, right, outer, wall) {
  const half = CHEST.d / 2;
  const shape = new T.Shape();
  shape.absellipse(0, 0, half + outer, LID.rise + outer, 0, Math.PI, false);
  if (wall) shape.absellipse(0, 0, half - wall, LID.rise - wall, Math.PI, 0, true);
  return new T.ExtrudeGeometry(shape, {
    depth: right - left,
    bevelEnabled: false,
    curveSegments: 14,
  })
    .rotateY(-Math.PI / 2)
    .translate(right, 0, 0);
}

/** 閉じた向きで作ったふたの部分を、後ろの縁のちょうつがいで開いて、箱の上に載せる */
function openLid(geometry) {
  const half = CHEST.d / 2;
  return geometry.translate(0, 0, half).rotateX(-LID.open).translate(0, CHEST_RIM, -half);
}

/** 箱の縁を囲む 4 本の棒。lift だけ外へ、inset だけ内へ出す */
function chestFrame(T, bottom, top, lift, inset) {
  const { w, d } = CHEST;
  const thick = lift + inset;
  const side = (sign) => (at) => sign * (at / 2 + (lift - inset) / 2);
  return [side(1), side(-1)].flatMap((out) => [
    slab(T, w + lift * 2, thick, bottom, top).translate(0, 0, out(d)),
    slab(T, thick, d - inset * 2, bottom, top).translate(out(w), 0, 0),
  ]);
}

/** 錠前。鍵穴を抜いた板を、箱の前の真ん中に付ける */
function lockGeometry(T) {
  const plate = new T.Shape()
    .moveTo(-0.09, 0.08)
    .lineTo(-0.09, -0.05)
    .quadraticCurveTo(-0.09, -0.11, 0, -0.12)
    .quadraticCurveTo(0.09, -0.11, 0.09, -0.05)
    .lineTo(0.09, 0.08);
  const hole = new T.Path().moveTo(-0.012, -0.075).lineTo(-0.012, -0.02);
  hole.absarc(0, 0, 0.028, Math.PI * 1.3, -Math.PI * 0.3, true).lineTo(0.012, -0.075);
  plate.holes.push(hole);
  return new T.ExtrudeGeometry(plate, {
    depth: 0.05,
    bevelEnabled: false,
    curveSegments: 8,
  }).translate(0, CHEST_RIM - 0.08, CHEST.d / 2 - 0.01);
}

/** 金貨の山の、(x, z) での高さ。縁の内側では縁より少し低い */
function pileHeight(x, z) {
  const round =
    Math.max(0, 1 - (x / (CHEST.w / 2)) ** 2) * Math.max(0, 1 - (z / (CHEST.d / 2)) ** 2);
  return CHEST_RIM - 0.02 + PILE * round;
}

/** 山の面に散らした金貨。毎回同じ並びになるよう、乱数を使わず、ひまわりの種の並び（137.5 度ずつ）にする */
function coinParts(T) {
  const area = {
    w: CHEST.w / 2 - CHEST.wall - COIN.radius,
    d: CHEST.d / 2 - CHEST.wall - COIN.radius,
  };
  return Array.from({ length: COINS }, (_, i) => {
    const turn = i * Math.PI * (3 - Math.sqrt(5));
    const ring = Math.sqrt((i + 0.5) / COINS);
    const [x, z] = [Math.cos(turn) * ring * area.w * 1.05, Math.sin(turn) * ring * area.d * 1.05];
    // 向きをそろえないと、重なった金貨に見える
    const tilt = 0.25 + (i % 5) * 0.13;
    return new T.CylinderGeometry(COIN.radius, COIN.radius, COIN.thickness, 16)
      .rotateX(tilt)
      .rotateY(turn * 1.7)
      .translate(x, pileHeight(x, z) + 0.012, z);
  });
}

/**
 * ふたの開いた、金貨の入った宝箱（docs/specs/treasure-chest-shape.md）。前（錠前の側）は +Z。返すのは箱とふたで、
 * 金具・金貨・宝石は userData.trims に入れ、addAccents が足す。全体の高さを height、底を y = bottom にする
 */
export function treasureChestGeometry(T, height, bottom) {
  const { w, d, wall } = CHEST;
  const { width, lift } = BAND;
  // ふたは、帯の部分と板の部分に分けて並べる。板の上に帯を重ねると、帯の側面が、自転の途中でほぼ真横を向いた
  // 細い面になり、描画の誤差で、手前にある板の表へ細い線になって漏れて見える
  const [strapIn, strapOut, end] = [BAND.x - width / 2, BAND.x + width / 2, w / 2 - width];
  const chest = mergeGeometries(T, [
    // 中は金貨で埋まって見えないので、底から金貨の下までは詰まった箱にする
    // 底は、金具の底と同じ面にならないよう少し上げる（重なると、ちらついて見える）
    slab(T, w, d, CHEST_BOTTOM + 0.006, CHEST_RIM - 0.12),
    ...chestFrame(T, CHEST_RIM - 0.12, CHEST_RIM, 0, wall),
    ...[
      lidArch(T, -strapIn, strapIn, 0, wall),
      lidArch(T, strapOut, end, 0, wall),
      lidArch(T, -end, -strapOut, 0, wall),
      // 側板。端の帯の内側にぴったり合わせる（重ねると、底が帯の底と同じ面になり、回るたびにちらつく）
      lidArch(T, w / 2 - wall, w / 2, -wall),
      lidArch(T, -w / 2, wall - w / 2, -wall),
    ].map(openLid),
  ]);
  const straps = [-BAND.x, BAND.x];
  const ends = [-1, 1].map((side) => side * (w / 2 - width / 2 + lift));
  const metal = mergeGeometries(T, [
    ...chestFrame(T, CHEST_BOTTOM, CHEST_BOTTOM + 0.06, lift, 0.01),
    ...chestFrame(T, CHEST_RIM - 0.05, CHEST_RIM + 0.008, lift, wall + 0.004),
    // 四隅の柱と、前と後ろの帯
    ...ends.flatMap((x) =>
      [-1, 1].map((side) =>
        slab(T, width, width, CHEST_BOTTOM + 0.05, CHEST_RIM - 0.04).translate(
          x,
          0,
          side * (d / 2 - width / 2 + lift),
        ),
      ),
    ),
    ...straps.flatMap((x) =>
      [-1, 1].map((side) =>
        slab(T, width, lift + 0.01, CHEST_BOTTOM + 0.05, CHEST_RIM - 0.04).translate(
          x,
          0,
          side * (d / 2 + (lift - 0.01) / 2),
        ),
      ),
    ),
    lockGeometry(T),
    ...[
      lidArch(T, strapIn, strapOut, lift, wall),
      lidArch(T, -strapOut, -strapIn, lift, wall),
      lidArch(T, end, w / 2 + lift, lift, wall),
      lidArch(T, -w / 2 - lift, -end, lift, wall),
      // ふたの前の縁。帯の先と同じ面にならないよう、帯より少し外へ出す
      slab(T, w + lift * 2 + 0.01, wall + lift + 0.006, -0.006, 0.05).translate(
        0,
        0,
        d / 2 - (wall - lift - 0.006) / 2,
      ),
    ].map(openLid),
  ]);
  const pile = new T.PlaneGeometry(w - wall * 2, d - wall * 2, 14, 10).rotateX(-Math.PI / 2);
  const points = pile.getAttribute('position');
  for (let i = 0; i < points.count; i++) {
    points.setY(i, pileHeight(points.getX(i), points.getZ(i)));
  }
  pile.computeVertexNormals();
  const coins = mergeGeometries(T, [pile, ...coinParts(T)]);
  const gems = mergeGeometries(
    T,
    [
      [-0.2, 0.1],
      [0.05, 0.14],
      [0.25, 0.02],
    ].map(([x, z], i) =>
      new T.OctahedronGeometry(0.058)
        .scale(1, 0.8, 1)
        .rotateY(i)
        .translate(x, pileHeight(x, z) + 0.05, z),
    ),
  );
  const geometries = [chest, metal, coins, gems];
  const top = Math.max(
    ...geometries.map((geometry) => {
      geometry.computeBoundingBox();
      return geometry.boundingBox.max.y;
    }),
  );
  const k = height / (top - CHEST_BOTTOM);
  for (const geometry of geometries) {
    geometry.scale(k, k, k).translate(0, bottom - CHEST_BOTTOM * k, 0);
  }
  chest.userData.trims = [
    { geometry: metal, colors: CHEST_METAL_COLORS },
    { geometry: coins, colors: COIN_COLORS },
    { geometry: gems, colors: GEM_COLORS },
  ];
  return chest;
}

// 雪だるまの寸法。高さ 1・底 -0.5 で作り、後で伸び縮みさせる
const SNOWMAN_BOTTOM = -0.5;
const SNOW_BODY = { y: -0.25, r: 0.3 };
const SNOW_HEAD = { y: 0.13, r: 0.2 };
const SCARF = { y: -0.01, ring: 0.165, tube: 0.045 };
const SCARF_TAIL = { x: 0.1, w: 0.085, top: -0.02, bottom: -0.215, lift: 0.02 };
const HAT = { brim: 0.205, brimBottom: 0.262, brimTop: 0.288, r: 0.135, top: 0.5 };
const TWIG = 0.014; // 腕の枝の太さ（半径）
const STRIPE_LIFT = 0.004; // 帯としまの、帽子・マフラーの面からの浮き
// 白い帯としま。帽子が白・黄など明るいときは紺
const SCARF_STRIPE_COLORS = [0xffffff, 0x1f2a5a];
const SNOW_COLORS = [0xffffff];
const COAL_COLORS = [0x1a1a1a];
const CARROT_COLORS = [0xff7a1a];
const TWIG_COLORS = [0x6b4226];

/** 雪玉の前の面の、(x, y) での奥行き */
function snowFront(ball, x, y) {
  return Math.sqrt(ball.r ** 2 - x ** 2 - (y - ball.y) ** 2);
}

/** 雪玉の前に半分埋めた、丸い炭 */
function coalDot(T, ball, x, y, r) {
  return new T.SphereGeometry(r, 14, 10).translate(x, y, snowFront(ball, x, y));
}

/** マフラーの垂れた端の、bottom から top までの部分。体の丸みに沿わせる */
function scarfTail(T, bottom, top, grow = 0) {
  const depth = 0.03 + grow * 2;
  const tail = new T.BoxGeometry(SCARF_TAIL.w + grow * 2, top - bottom, depth, 4, 8, 1);
  tail.translate(SCARF_TAIL.x, (top + bottom) / 2, 0);
  const points = tail.getAttribute('position');
  for (let i = 0; i < points.count; i++) {
    const front = snowFront(SNOW_BODY, points.getX(i), points.getY(i));
    points.setZ(i, points.getZ(i) + front + SCARF_TAIL.lift - 0.015);
  }
  tail.computeVertexNormals();
  return tail;
}

/** from から to への枝。先を細くする */
function twig(T, from, to, r) {
  const [a, b] = [new T.Vector3(...from), new T.Vector3(...to)];
  const along = b.clone().sub(a);
  const turn = new T.Quaternion().setFromUnitVectors(
    new T.Vector3(0, 1, 0),
    along.clone().normalize(),
  );
  return new T.CylinderGeometry(r * 0.75, r, along.length(), 8)
    .applyQuaternion(turn)
    .translate(...a.add(b).divideScalar(2).toArray());
}

/**
 * 帽子とマフラーの付いた雪だるま（docs/specs/snowman-shape.md）。前（顔）は +Z。返すのは帽子とマフラーで、
 * 雪・顔・腕は userData.trims に入れ、addAccents が足す。帽子の上までの全体の高さを height、底を y = bottom にする
 */
export function snowmanGeometry(T, height, bottom) {
  const wear = mergeGeometries(T, [
    new T.CylinderGeometry(HAT.brim, HAT.brim, HAT.brimTop - HAT.brimBottom, 48).translate(
      0,
      (HAT.brimTop + HAT.brimBottom) / 2,
      0,
    ),
    // 筒の底は、つばの中に沈める（つばの上の面と重なると、ちらついて見える）
    new T.CylinderGeometry(HAT.r, HAT.r, HAT.top - HAT.brimTop + 0.01, 48).translate(
      0,
      (HAT.top + HAT.brimTop - 0.01) / 2,
      0,
    ),
    new T.TorusGeometry(SCARF.ring, SCARF.tube, 14, 56)
      .rotateX(Math.PI / 2)
      .translate(0, SCARF.y, 0),
    scarfTail(T, SCARF_TAIL.bottom, SCARF_TAIL.top),
  ]);
  const scarfStripe = (degrees) => {
    const arc = (12 * Math.PI) / 180;
    // 輪は +X から始まるので、しまの真ん中が前（+Z）から degrees の所に来るように回す
    return new T.TorusGeometry(SCARF.ring, SCARF.tube + STRIPE_LIFT, 14, 4, arc)
      .rotateX(Math.PI / 2)
      .rotateY((degrees * Math.PI) / 180 - Math.PI / 2 + arc / 2)
      .translate(0, SCARF.y, 0);
  };
  const stripes = mergeGeometries(T, [
    new T.CylinderGeometry(HAT.r + STRIPE_LIFT * 2, HAT.r + STRIPE_LIFT * 2, 0.065, 48).translate(
      0,
      HAT.brimTop + 0.0275,
      0,
    ),
    scarfTail(T, -0.195, -0.165, STRIPE_LIFT),
    scarfTail(T, -0.14, -0.12, STRIPE_LIFT),
    ...[-145, -100, -55, 55, 100, 145].map(scarfStripe),
  ]);
  const base = Math.asin((SNOWMAN_BOTTOM - SNOW_BODY.y) / SNOW_BODY.r);
  const steps = 32;
  const snow = mergeGeometries(T, [
    new T.LatheGeometry(
      [
        // 底の平らな円。縁の点を 2 つ重ねないと、円の縁が丸く陰って浮いて見える
        new T.Vector2(0, SNOWMAN_BOTTOM),
        new T.Vector2(Math.cos(base) * SNOW_BODY.r - 0.004, SNOWMAN_BOTTOM),
        ...Array.from({ length: steps + 1 }, (_, i) => {
          const a = base + ((Math.PI / 2 - base) * i) / steps;
          return new T.Vector2(Math.cos(a) * SNOW_BODY.r, SNOW_BODY.y + Math.sin(a) * SNOW_BODY.r);
        }),
      ],
      56,
    ),
    new T.SphereGeometry(SNOW_HEAD.r, 48, 32).translate(0, SNOW_HEAD.y, 0),
  ]);
  const coal = mergeGeometries(T, [
    ...[-0.065, 0.065].map((x) => coalDot(T, SNOW_HEAD, x, 0.175, 0.024)),
    ...[-2, -1, 0, 1, 2].map((i) =>
      coalDot(T, SNOW_HEAD, i * 0.034, 0.057 + i * i * 0.0055, 0.0125),
    ),
    ...[-0.13, -0.23, -0.33].map((y) => coalDot(T, SNOW_BODY, 0, y, 0.026)),
  ]);
  const nose = new T.ConeGeometry(0.032, 0.17, 20)
    .rotateX(Math.PI / 2)
    .translate(0, 0.125, SNOW_HEAD.r + 0.06);
  const arms = mergeGeometries(
    T,
    [-1, 1].flatMap((side) => [
      twig(T, [side * 0.22, -0.13, 0], [side * 0.48, 0.05, 0], TWIG),
      twig(T, [side * 0.4, -0.006, 0], [side * 0.42, 0.075, 0.01], TWIG * 0.75),
      twig(T, [side * 0.42, 0.008, 0], [side * 0.49, -0.005, 0.01], TWIG * 0.75),
    ]),
  );
  for (const geometry of [wear, stripes, snow, coal, nose, arms]) {
    geometry.scale(height, height, height).translate(0, bottom - SNOWMAN_BOTTOM * height, 0);
  }
  wear.userData.trims = [
    { geometry: stripes, colors: SCARF_STRIPE_COLORS },
    { geometry: snow, colors: SNOW_COLORS },
    { geometry: coal, colors: COAL_COLORS },
    { geometry: nose, colors: CARROT_COLORS },
    { geometry: arms, colors: TWIG_COLORS },
  ];
  return wear;
}

// 優勝カップの寸法。高さ 1・底 -0.5 で作り、後で伸び縮みさせる
const TROPHY_BOTTOM = -0.5;
const PLINTH = { r: 0.2, top: -0.4, upperR: 0.155, upperTop: -0.3 };
const PLATE = { w: 0.16, bottom: -0.475, top: -0.425 };
const CUP_RIM = { r: 0.27, tube: 0.016 };
const CUP_STAR = { y: 0.22, r: 0.105, lift: 0.005, rings: 3 };
// カップの外側と内側の輪郭（中心からの距離, 高さ）。外側は脚の付け根から口まで
const CUP_OUTSIDE = [
  [0.12, -0.3],
  [0.095, -0.275],
  [0.045, -0.235],
  [0.034, -0.17],
  [0.036, -0.105],
  [0.075, -0.065],
  [0.17, -0.005],
  [0.225, 0.08],
  [0.243, 0.18],
  [0.248, 0.32],
  [0.26, 0.44],
  [0.276, 0.484],
];
const CUP_INSIDE = [
  [0.264, 0.484],
  [0.248, 0.44],
  [0.235, 0.32],
  [0.23, 0.18],
  [0.21, 0.085],
  [0.14, 0.01],
  [0, -0.03],
];
const HANDLE = [
  // 両端は横向きに入れ、薄いカップの内側へ突き抜けないようにする
  [0.247, 0.385],
  [0.29, 0.39],
  [0.35, 0.42],
  [0.435, 0.41],
  [0.462, 0.32],
  [0.42, 0.2],
  [0.33, 0.11],
  [0.26, 0.08],
  [0.214, 0.077],
];
// こげ茶の台座と星。カップが紺・黒など濃いときはクリーム色
const PLINTH_COLORS = [0x2b1d16, 0xfff6e0];

/** 輪郭の点をなめらかにつないで、縦の軸のまわりに回した面 */
function turned(T, points) {
  const curve = new T.SplineCurve(points.map(([x, y]) => new T.Vector2(x, y)));
  // 曲線が軸を越えると面が裏返るので、軸までで止める
  const outline = curve.getPoints(48).map(({ x, y }) => new T.Vector2(Math.max(0, x), y));
  return new T.LatheGeometry(outline, 56);
}

/** カップの外側の、高さ y での半径 */
function cupRadius(y) {
  const i = CUP_OUTSIDE.findIndex(([, top]) => top >= y);
  const [[r0, y0], [r1, y1]] = [CUP_OUTSIDE[i - 1], CUP_OUTSIDE[i]];
  return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
}

/**
 * カップの前の星。厚みを付けると、裏の面が薄いカップの壁を透けて内側に点々と見えるので、表だけの面にして
 * カップの丸みに沿わせる。中心から縁までを rings 段に分け、面の途中がカップに沈まないようにする
 */
function cupStar(T) {
  const { y: middle, r: size, lift, rings } = CUP_STAR;
  const corners = 10;
  const onCup = (ring, corner) => {
    const reach = (size * (corner % 2 === 0 ? 1 : 0.42) * ring) / rings;
    const angle = Math.PI / 2 + (corner * Math.PI * 2) / corners;
    const [x, y] = [Math.cos(angle) * reach, middle + Math.sin(angle) * reach];
    return [x, y, Math.sqrt((cupRadius(y) + lift) ** 2 - x ** 2)];
  };
  const position = [];
  const index = [];
  for (let ring = 0; ring <= rings; ring++) {
    for (let corner = 0; corner < corners; corner++) position.push(...onCup(ring, corner));
  }
  for (let ring = 0; ring < rings; ring++) {
    for (let corner = 0; corner < corners; corner++) {
      const [a, b] = [corner, (corner + 1) % corners].map((c) => ring * corners + c);
      const [c, d] = [a + corners, b + corners];
      index.push(a, c, d);
      // いちばん内側の段は、中心の 1 点につぶれている
      if (ring > 0) index.push(a, d, b);
    }
  }
  const star = new T.BufferGeometry();
  star.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  star.setIndex(index);
  star.computeVertexNormals();
  return star;
}

/**
 * 取っ手と台座の付いた優勝カップ（docs/specs/trophy-shape.md）。前（+Z）と後ろは同じ見た目。返すのはカップ・取っ手・
 * 脚・銘板で、台座と星は userData.trims に入れ、addAccents が足す。カップの口までの高さを height、底を y = bottom にする
 */
export function trophyGeometry(T, height, bottom) {
  const handle = new T.CatmullRomCurve3(HANDLE.map(([x, y]) => new T.Vector3(x, y, 0)));
  const plateFront = PLINTH.r + 0.008;
  const cup = mergeGeometries(T, [
    turned(T, CUP_OUTSIDE),
    turned(T, CUP_INSIDE),
    new T.SphereGeometry(0.056, 28, 18).scale(1, 0.7, 1).translate(0, -0.165, 0),
    new T.TorusGeometry(CUP_RIM.r, CUP_RIM.tube, 12, 56)
      .rotateX(Math.PI / 2)
      .translate(0, -TROPHY_BOTTOM - CUP_RIM.tube, 0),
    ...[0, Math.PI].map((turn) => new T.TubeGeometry(handle, 40, 0.021, 12).rotateY(turn)),
    // 銘板は台座を前後に貫く 1 枚にする
    slab(T, PLATE.w, plateFront * 2, PLATE.bottom, PLATE.top),
  ]);
  const plinth = mergeGeometries(T, [
    new T.CylinderGeometry(PLINTH.r, PLINTH.r, PLINTH.top - TROPHY_BOTTOM, 56).translate(
      0,
      (PLINTH.top + TROPHY_BOTTOM) / 2,
      0,
    ),
    // 上の段の底は、下の段の中に沈める（面が重なると、ちらついて見える）
    new T.CylinderGeometry(
      PLINTH.upperR,
      PLINTH.upperR,
      PLINTH.upperTop - PLINTH.top + 0.01,
      56,
    ).translate(0, (PLINTH.upperTop + PLINTH.top - 0.01) / 2, 0),
    cupStar(T),
    cupStar(T).rotateY(Math.PI),
  ]);
  for (const geometry of [cup, plinth]) {
    geometry.scale(height, height, height).translate(0, bottom - TROPHY_BOTTOM * height, 0);
  }
  cup.userData.trims = [{ geometry: plinth, colors: PLINTH_COLORS }];
  return cup;
}

const HOUSE_BOTTOM = -0.5;
const HOUSE_WALL = { w: 0.76, d: 0.42 };
// d は棟の長さ。棟は前の端まで同じ高さで続くので、これより長いと、大きく・近くに置いて見上げたときに棟の先がラベルの文字を隠す。
// 屋根の外側の面は、高さ 0.5 の棟から pitch の傾きで下りる。thick は縦に測った厚み、sink は壁の上の端を屋根に差し込む深さ
const ROOF = { half: 0.46, d: 0.54, top: 0.5, pitch: 0.95, thick: 0.09, sink: 0.03 };
const CHIMNEY = { x: 0.2, z: -0.08, w: 0.11, cap: 0.145, top: 0.47 };
const DOOR = { x: -0.17, w: 0.17, top: -0.2 };
/** 窓（x は壁の真ん中から右への位置、y は中心の高さ） */
const FRONT_WINDOW = { x: 0.16, y: -0.19, w: 0.22, h: 0.2 };
const BACK_WINDOWS = [-0.17, 0.17].map((x) => ({ ...FRONT_WINDOW, x }));
const SIDE_WINDOW = { x: 0, y: -0.19, w: 0.18, h: 0.2 };
const ATTIC_WINDOW = { x: 0, y: 0.15, w: 0.13, h: 0.13 };
const FRAME = { bar: 0.022, lift: 0.014 }; // 窓・扉の枠の太さと、壁からの浮き
/** 壁の色の候補。先がふだんの色で、淡い色の屋根では次の色になる */
const HOUSE_WALL_COLORS = [0xfff6e0, 0x5a3a26];
const HOUSE_FRAME_COLORS = [0xffffff];
const HOUSE_PANE_COLORS = [0x3d5a73];

/** 屋根の外側の面の、棟から横へ x の所の高さ */
const roofAt = (x) => ROOF.top - ROOF.pitch * Math.abs(x);

/** 前から見た輪郭（[x, y] の並び）を、前後に depth の厚みを持たせて真ん中に置く */
function extruded(T, points, depth) {
  const outline = new T.Shape(points.map(([x, y]) => new T.Vector2(x, y)));
  return new T.ExtrudeGeometry(outline, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2);
}

/** 前の壁（z = 0 の面）に付ける枠の棒。壁に少し埋める */
function frameBar(T, x, y, w, h) {
  const sunk = 0.01;
  return new T.BoxGeometry(w, h, FRAME.lift + sunk).translate(x, y, (FRAME.lift - sunk) / 2);
}

/** 前の壁に付ける窓の枠（十字の桟つき） */
function windowFrame(T, { x, y, w, h }) {
  const { bar } = FRAME;
  return [
    ...[-1, 1].map((side) => frameBar(T, x + (side * (w - bar)) / 2, y, bar, h)),
    ...[-1, 1].map((side) => frameBar(T, x, y + (side * (h - bar)) / 2, w, bar)),
    frameBar(T, x, y, bar * 0.6, h),
    frameBar(T, x, y, w, bar * 0.6),
  ];
}

/** 前の壁に付ける窓のガラス。壁のすぐ裏に面を置かないよう、表だけの面にする（縁は枠が隠す） */
function windowPane(T, { x, y, w, h }) {
  const inset = FRAME.bar;
  return new T.PlaneGeometry(w - inset, h - inset).translate(x, y, 0.006);
}

/** 窓を、前・後ろ・左右の壁の面へ移す。make は、前の壁（z = 0 の面）での形の並びを返す */
function onHouseWalls(make) {
  const { w, d } = HOUSE_WALL;
  const place = (windows, turn, distance) =>
    windows.flatMap(make).map((g) => g.translate(0, 0, distance).rotateY(turn));
  return [
    ...place([FRONT_WINDOW, ATTIC_WINDOW], 0, d / 2),
    ...place([...BACK_WINDOWS, ATTIC_WINDOW], Math.PI, d / 2),
    ...[-1, 1].flatMap((side) => place([SIDE_WINDOW], (side * Math.PI) / 2, w / 2)),
  ];
}

/**
 * 三角屋根と煙突の付いた家（docs/specs/house-shape.md）。前（+Z）に扉がある。返すのは屋根と扉で、壁・枠・ガラスは
 * userData.trims に入れ、addAccents が足す。棟の先までの高さを height、底を y = bottom にする
 */
export function houseGeometry(T, height, bottom) {
  const { half, thick, sink } = ROOF;
  const { w, d } = HOUSE_WALL;
  const eave = roofAt(half);
  const doorHeight = DOOR.top - HOUSE_BOTTOM;
  const roof = mergeGeometries(T, [
    extruded(
      T,
      [
        [0, ROOF.top],
        [-half, eave],
        [-half, eave - thick],
        [0, ROOF.top - thick],
        [half, eave - thick],
        [half, eave],
      ],
      ROOF.d,
    ),
    // 扉。底は、壁の底と同じ面にならないよう少し上げる（重なると、ちらついて見える）
    new T.BoxGeometry(DOOR.w, doorHeight - 0.004, 0.02).translate(
      DOOR.x,
      (DOOR.top + HOUSE_BOTTOM + 0.004) / 2,
      d / 2 - 0.004,
    ),
  ]);
  const wallTop = (x) => roofAt(x) - thick + sink;
  const { x, z, cap, top } = CHIMNEY;
  const walls = mergeGeometries(T, [
    extruded(
      T,
      [
        [-w / 2, HOUSE_BOTTOM],
        [w / 2, HOUSE_BOTTOM],
        [w / 2, wallTop(w / 2)],
        [0, wallTop(0)],
        [-w / 2, wallTop(w / 2)],
      ],
      d,
    ),
    slab(T, CHIMNEY.w, CHIMNEY.w, roofAt(x + CHIMNEY.w / 2) - 0.05, top - 0.02).translate(x, 0, z),
    slab(T, cap, cap, top - 0.035, top).translate(x, 0, z),
  ]);
  const { bar } = FRAME;
  const frames = mergeGeometries(T, [
    ...onHouseWalls((window) => windowFrame(T, window)),
    ...[
      ...[-1, 1].map((side) =>
        frameBar(
          T,
          DOOR.x + (side * (DOOR.w + bar)) / 2,
          (DOOR.top + HOUSE_BOTTOM + 0.004) / 2,
          bar,
          doorHeight - 0.004,
        ),
      ),
      frameBar(T, DOOR.x, DOOR.top + bar / 2, DOOR.w + bar * 2, bar),
      // 扉の取っ手
      new T.SphereGeometry(0.014, 16, 12).translate(DOOR.x + DOOR.w * 0.32, -0.36, 0.014),
    ].map((g) => g.translate(0, 0, d / 2)),
  ]);
  const panes = mergeGeometries(
    T,
    onHouseWalls((window) => [windowPane(T, window)]),
  );
  for (const geometry of [roof, walls, frames, panes]) {
    geometry.scale(height, height, height).translate(0, bottom - HOUSE_BOTTOM * height, 0);
  }
  roof.userData.trims = [
    { geometry: walls, colors: HOUSE_WALL_COLORS },
    { geometry: frames, colors: HOUSE_FRAME_COLORS },
    { geometry: panes, colors: HOUSE_PANE_COLORS },
  ];
  return roof;
}

const CAR_HALF = 0.5; // 前後の長さ 1 の半分。y は地面からの高さ
const CAR = { w: 0.42, cabinW: 0.35, floor: 0.065, top: 0.45 };
const WHEEL = { r: 0.095, arch: 0.115, w: 0.075, hub: 0.05, x: [-0.29, 0.29] };
/** 横から見た客室の輪郭（後ろの下・前の下・前の上・後ろの上） */
const CABIN = [
  [-0.42, 0.24],
  [0.215, 0.24],
  [0.06, CAR.top],
  [-0.31, CAR.top],
];
const CAR_WINDOW = { bottom: 0.268, top: 0.418, rim: 0.032, pillar: [-0.13, -0.09] };
/** 窓の色の候補。先が明るい色の車、次が濃い色の車の窓になる */
const CAR_GLASS_COLORS = [0x24384a, 0xd6ecf5];
const TIRE_COLORS = [0x1a1a1a];
const CAR_METAL_COLORS = [0xe4e8ec];
const HEADLIGHT_COLORS = [0xfff0b8];
const TAIL_LIGHT_COLORS = [0xd7263d];

/** 客室の前（または後ろ）の斜めの面の、高さ y での前後の位置 */
function cabinEdge(y, [[x0, y0], [x1, y1]]) {
  return x0 + ((x1 - x0) * (y - y0)) / (y1 - y0);
}
const cabinFront = (y) => cabinEdge(y, [CABIN[1], CABIN[2]]);
const cabinRear = (y) => cabinEdge(y, [CABIN[0], CABIN[3]]);

/** 横から見た車体の下の部分の輪郭。車輪の所は丸く欠く */
function carBodyOutline() {
  const arch = (cx) => {
    const { r, arch: radius } = WHEEL;
    const start = Math.asin((r - CAR.floor) / radius);
    const steps = 20;
    return Array.from({ length: steps + 1 }, (_, i) => {
      const a = Math.PI + start - ((Math.PI + start * 2) * i) / steps;
      return [cx + Math.cos(a) * radius, r + Math.sin(a) * radius];
    });
  };
  return [
    [-CAR_HALF, 0.1],
    [-0.48, CAR.floor],
    ...WHEEL.x.flatMap(arch),
    [0.48, CAR.floor],
    [CAR_HALF, 0.1],
    [CAR_HALF, 0.17],
    [0.488, 0.208],
    [0.45, 0.23],
    [0.2, 0.262],
    [-0.42, 0.27],
    [-0.48, 0.258],
    [-CAR_HALF, 0.22],
  ];
}

/** 外から見て左回りの角 [x, y, z] を結んだ、表だけの面（窓のガラス） */
function glassPane(T, corners) {
  const [a, b, c] = corners.map((p) => new T.Vector3(...p));
  const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
  const pane = new T.BufferGeometry();
  const lifted = corners.flatMap((p) =>
    new T.Vector3(...p).addScaledVector(normal, 0.004).toArray(),
  );
  pane.setAttribute('position', new T.Float32BufferAttribute(lifted, 3));
  const normals = corners.flatMap(() => normal.toArray());
  pane.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  pane.setIndex([0, 1, 2, 0, 2, 3]);
  return pane;
}

function carWindows(T) {
  const { bottom, top, rim, pillar } = CAR_WINDOW;
  const side = CAR.cabinW / 2;
  const across = side - rim;
  // 横の窓の [x, y]。前の席と後ろの席
  const doors = [
    [
      [pillar[1], bottom],
      [cabinFront(bottom) - rim, bottom],
      [cabinFront(top) - rim, top],
      [pillar[1], top],
    ],
    [
      [cabinRear(bottom) + rim, bottom],
      [pillar[0], bottom],
      [pillar[0], top],
      [cabinRear(top) + rim, top],
    ],
  ];
  return [
    ...doors.map((door) => door.map(([x, y]) => [x, y, side])),
    ...doors.map((door) => door.map(([x, y]) => [x, y, -side]).reverse()),
    [
      [cabinFront(bottom), bottom, across],
      [cabinFront(bottom), bottom, -across],
      [cabinFront(top), top, -across],
      [cabinFront(top), top, across],
    ],
    [
      [cabinRear(bottom), bottom, -across],
      [cabinRear(bottom), bottom, across],
      [cabinRear(top), top, across],
      [cabinRear(top), top, -across],
    ],
  ].map((corners) => glassPane(T, corners));
}

/**
 * 乗用車（docs/specs/car-shape.md）。前は右（+X）、横の面が表（+Z）を向く。返すのは車体で、窓・タイヤ・金属の所・
 * ライトは userData.trims に入れ、addAccents が足す。前後の長さを length、タイヤの下を y = bottom にする
 */
export function carGeometry(T, length, bottom) {
  const side = CAR.w / 2;
  const bothSides = [-1, 1];
  const wheels = WHEEL.x.flatMap((x) => bothSides.map((z) => [x, z]));
  /** 車輪と同じ向きの円柱。外側の面が、車体の横の面から out だけ出る */
  const disc = (x, z, r, w, out) =>
    new T.CylinderGeometry(r, r, w, 32)
      .rotateX(Math.PI / 2)
      .translate(x, WHEEL.r, z * (side + out - w / 2));
  const box = (w, h, d, x, y, z) => new T.BoxGeometry(w, h, d).translate(x, y, z);
  /** 左右のライト。角を包み、前後からも横からも見せる。out は車体の面からの出っぱり */
  const lights = (end, y, h, d, out) =>
    bothSides.map((z) =>
      box(0.06, h, d, end * (CAR_HALF + out - 0.03), y, z * (side + out - d / 2)),
    );
  const body = mergeGeometries(T, [
    extruded(T, carBodyOutline(), CAR.w),
    extruded(T, CABIN, CAR.cabinW),
  ]);
  const windows = mergeGeometries(T, carWindows(T));
  const tires = mergeGeometries(T, [
    ...wheels.map(([x, z]) => disc(x, z, WHEEL.r, WHEEL.w, -0.004)),
    // 前のライトの縁。白・黄の車でも、ライトが車体に溶けないようにする
    ...lights(1, 0.178, 0.062, 0.097, 0.003),
    // 車輪のまわりのすき間から、向こう側が見えないようにする
    ...WHEEL.x.map((x) =>
      slab(T, WHEEL.arch * 2 + 0.02, CAR.w - 0.12, 0.075, 0.225).translate(x, 0, 0),
    ),
  ]);
  const metal = mergeGeometries(T, [
    ...wheels.map(([x, z]) => disc(x, z, WHEEL.hub, 0.02, 0.002)),
    // 扉の取っ手
    ...[-0.06, -0.29].flatMap((x) =>
      bothSides.map((z) => box(0.05, 0.012, 0.014, x, 0.232, z * side)),
    ),
    // 前後の番号札
    ...bothSides.map((x) => box(0.014, 0.036, 0.11, x * CAR_HALF, 0.125, 0)),
  ]);
  const headlights = mergeGeometries(T, lights(1, 0.178, 0.044, 0.088, 0.007));
  const tailLights = mergeGeometries(T, lights(-1, 0.195, 0.055, 0.09, 0.004));
  const parts = [body, windows, tires, metal, headlights, tailLights];
  for (const geometry of parts) geometry.scale(length, length, length).translate(0, bottom, 0);
  body.userData.trims = [
    { geometry: windows, colors: CAR_GLASS_COLORS },
    { geometry: tires, colors: TIRE_COLORS },
    { geometry: metal, colors: CAR_METAL_COLORS },
    { geometry: headlights, colors: HEADLIGHT_COLORS },
    { geometry: tailLights, colors: TAIL_LIGHT_COLORS },
  ];
  return body;
}

/**
 * 体と別の色の部分のある形の mesh に、その部分（魚・鳥の目、プレゼント箱のリボン、クリスマスツリーの飾り、だるまの顔と模様、ケーキのクリーム・いちご・火、宝箱の金具・金貨・宝石、雪だるまの帯・雪・顔・腕、優勝カップの台座・星、家の壁・窓、車の窓・タイヤ・ライト）を足し、足した mesh の一覧を返す。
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

// 表（+Z）のある形。だるま・宝箱・雪だるまは立体だが、顔・錠前と中身が前からしか見えない。優勝カップは、横から見ると取っ手が隠れる。家は、扉が前にしか無い。
// 車は、横を向けると前（+X）が「周りを回る」で進む向きになる
const FRONT_SHAPES = [
  ...FLAT_SHAPES,
  'daruma',
  'treasureChest',
  'snowman',
  'trophy',
  'house',
  'car',
];

/**
 * 表のある形なら、表（+Z）を体験する人のいる原点へ向ける。ほかの形は向けない（いままでの見た目を変えない）。
 * 向けないと、自転しない板を横の方角に置いたときに真横から見えて線のように薄くなる。動かすたびに呼び直す
 */
export function faceViewer(shape, holder) {
  if (!FRONT_SHAPES.includes(shape)) return;
  holder.rotation.y = Math.atan2(-holder.position.x, -holder.position.z);
}

// 上下のある形。横の軸でも回すと逆さになる
const UPRIGHT_SHAPES = [
  'balloon',
  'gift',
  'christmasTree',
  'daruma',
  'cake',
  'treasureChest',
  'snowman',
  'trophy',
  'house',
  'car',
];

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
