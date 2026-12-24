// 画像トラッキングの部品の、登場の動き（docs/specs/part-appear.md）と出た後の動き（docs/specs/part-motion.md）。姿を数で返すだけで、three.js の物は動かさない。

const APPEAR_SECONDS = 0.6;
/** 起き上がる・落ちる・回る動きは、0.6 秒では速すぎて目で追えない（360 度の登場と同じ長さ） */
const MOVE_SECONDS = 0.9;
/** 起き上がる・落ちてくる部品が、急に現れないように濃くなる長さ（秒） */
const FADE_IN_SECONDS = 0.3;
/** 落ち始める高さ（画像の幅に対する割合）・着くまでの割合・着いた後に弾む高さ（落ちた高さに対する割合） */
const DROP_HEIGHT = 0.8;
const DROP_LANDS = 0.6;
const DROP_HOP = 0.08;
/** 大きさ 0 は行列の逆が取れず、押した所の判定が数でなくなる */
const MIN_SCALE = 0.001;

/** 行き過ぎてから戻る進み方。c が大きいほど行き過ぎる（1.7 で約 1 割、1 で 4%） */
const easeOutBack = (p, c = 1.7) => 1 + (c + 1) * (p - 1) ** 3 + c * (p - 1) ** 2;

export const appearSeconds = (appear) =>
  ['stand', 'drop', 'spin'].includes(appear) ? MOVE_SECONDS : APPEAR_SECONDS;

function dropHeight(p) {
  if (p < DROP_LANDS) return DROP_HEIGHT * (1 - (p / DROP_LANDS) ** 2);
  const hop = (p - DROP_LANDS) / (1 - DROP_LANDS);
  return DROP_HEIGHT * DROP_HOP * 4 * hop * (1 - hop);
}

/**
 * 立体を lean だけ寝かせたとき、中心からいちばん低い点までの深さ。points は形の頂点で、中心から見た高さと厚みの組
 * （[高さ, 厚み, 高さ, 厚み, …]）。形の外枠の角で測ると、球や円すいが浮いて見える
 */
export function reachBelow(points, lean) {
  const cos = Math.cos(lean);
  const sin = Math.sin(lean);
  let lowest = 0;
  for (let i = 0; i < points.length; i += 2)
    lowest = Math.min(lowest, points[i] * cos - points[i + 1] * sin);
  return -lowest;
}

/** 寝た姿から起こす。板は下の端を軸にする。立体は、下の端を軸にすると厚みの半分が画像に沈むので、中心を軸にする */
function standPose(p, { angle, height = 0, solid }) {
  // 大きく行き過ぎると、背の高い板の上の端が、手前に並べた部品に届く。
  // 起き始めは薄くて見えにくいので、濃くなってから大きく動くよう、始まりを遅くする（p ** 2）
  const lean = -angle * (1 - easeOutBack(p ** 2, 1));
  if (solid) {
    // いちばん低い所を、寝て画像に載った高さ（0）から、立った姿の高さ（下が画像に沈む形では負）まで下ろす
    const { center, size, points } = solid;
    const bottom = center - reachBelow(points, 0) * size;
    const now = reachBelow(points, lean) * size + bottom * Math.cos(lean);
    return { lean, y: center * Math.sin(lean), z: now - center * Math.cos(lean) };
  }
  const hinge = (-height / 2) * Math.cos(angle);
  return { lean, y: hinge * (1 - Math.cos(lean)), z: -hinge * Math.sin(lean) };
}

/**
 * 出てから seconds 秒の姿。angle は登場し終えたときに起きている角度（ラジアン）、height は板の高さ。
 * 立体は solid に、立った姿の中心の高さ（center）・大きさ（size）・頂点（points。reachBelow を見る）を渡す（板は null）。
 * opacity 濃さ / scale 大きさの倍率 / raise 設定した浮きに掛ける割合 / turn 画像の法線まわりの向き /
 * lean 画像の横の辺まわりの向き / y・z 置いた所からのずれ
 */
export function appearPose(appear, seconds, place) {
  const pose = { opacity: 1, scale: 1, raise: 1, turn: 0, lean: 0, y: 0, z: 0 };
  const p = Math.min(1, seconds / appearSeconds(appear));
  if (p >= 1 || appear === 'instant') return pose;
  if (appear === 'fade') return { ...pose, opacity: p };
  if (appear === 'pop') return { ...pose, scale: Math.max(MIN_SCALE, easeOutBack(p)), raise: p };
  if (appear === 'spin') {
    return {
      ...pose,
      scale: Math.max(MIN_SCALE, 1 - (1 - p) ** 3),
      turn: Math.PI * 2 * (1 - p) ** 2,
    };
  }
  const opacity = Math.min(1, seconds / FADE_IN_SECONDS);
  if (appear === 'drop') return { ...pose, opacity, z: dropHeight(p) };
  return { ...pose, opacity, ...standPose(p, place) };
}

const TURN = Math.PI * 2;
/** 出た後の動きの幅（部品の大きさに対する割合・角度・倍率） */
const FLOAT_RISE = 0.12;
const BOUNCE_RISE = 0.15;
const SWAY_ANGLE = (8 * Math.PI) / 180;
const PULSE_GROW = 0.1;
/** 出た後の動きの、1 回の秒数 */
const MOTION_SECONDS = { float: 3.6, bounce: 0.9, sway: 2.4, pulse: 1.8 };
/** 止まった姿から、いっぱいの幅で動くまでの秒数 */
const EASE_IN_SECONDS = 0.6;
/** 黄金比の端数。番号に掛けると、隣どうしも離れた番号どうしも重ならない */
const GOLDEN = 0.618;

/**
 * 登場し終えてから since 秒の、出た後の動きの姿。止まった姿から、だんだん幅を広げて動き出す。
 * 何回目のどこかは、全部の部品で共通の時計 clock（秒）と、同じ動きの部品の中での番号 order で決める。
 * 部品ごとの始まりから数えると、待ち時間や登場の長さの違いで、ずらした分が打ち消されて動きがそろう。
 * angle は起きている角度（立体は直角）、size は部品の幅、sink は止まった姿で画像の面より下にある深さ（立体だけ。球やハートは下が沈んでいる）。
 * scale 大きさの倍率 / roll 部品の正面の軸まわりの傾き / y・z 置いた所からのずれ。
 * どれも置いた所を中心に動かす（立てた部品では下の端なので、画像に沈まない）
 */
export function motionPose(motion, { since, clock, order }, { angle, size, sink = 0 }) {
  const pose = { scale: 1, roll: 0, y: 0, z: 0 };
  const seconds = MOTION_SECONDS[motion];
  if (seconds === undefined || since <= 0) return pose;
  const p = Math.min(1, since / EASE_IN_SECONDS);
  const strength = p * p * (3 - 2 * p);
  const turn = (clock / seconds + order * GOLDEN) % 1;
  /** 0 からなめらかに 1 まで上がって戻る */
  const swell = (strength * (1 - Math.cos(turn * TURN))) / 2;
  if (motion === 'sway') {
    pose.roll = SWAY_ANGLE * strength * Math.sin(turn * TURN);
    // 傾いて下がる側の角が、画像に沈む分だけ手前に出す
    pose.z = (size / 2) * Math.abs(Math.sin(pose.roll)) * Math.sin(angle);
    return pose;
  }
  if (motion === 'pulse') {
    pose.scale = 1 + PULSE_GROW * swell;
    pose.z = sink * (pose.scale - 1);
    return pose;
  }
  const rise =
    motion === 'float' ? FLOAT_RISE * swell : BOUNCE_RISE * strength * 4 * turn * (1 - turn);
  pose.y = rise * size * Math.cos(angle);
  pose.z = rise * size * Math.sin(angle);
  return pose;
}

/** 頭（前）が +X にある形。どれも画像の面に立つので、画像の法線まわりに回せば、立ったまま向きが変わる */
const HEADED_SHAPES = ['fish', 'bird', 'car'];
/** 起き上がった後に、進む向きへ向き直る長さ（秒） */
const HEADING_SECONDS = 0.5;

/**
 * 中心の周りを回る形の頭を、進む向き（反時計回りの円の接線）へ向ける角度（part-orbit-heading.md）。変えない部品は 0。
 * x・y は中心から見た、回り始める位置、speed は回る速さ（ラジアン/秒）、shownFor は出てからの秒数。
 * 止めた表示は speed 0・shownFor 無限大で、登場し終えた姿になる
 */
export function orbitHeading({ shape, orbit, spin, appear }, { x, y, speed, shownFor }) {
  if (!orbit || spin || !HEADED_SHAPES.includes(shape) || (x === 0 && y === 0)) return 0;
  const start = Math.atan2(x, -y);
  if (speed === 0) return start;
  if (appear !== 'stand') return start + speed * shownFor;
  // 横を向いたまま寝た姿から起きると画像に沈むので、起き終えてから向き直る。近いほうの回り方は、起き終えたときの
  // 向きで 1 回だけ決める（毎フレーム決めると、向き直る途中で反対側へ跳ねる）
  const risen = appearSeconds(appear);
  const landed = start + speed * risen;
  const nearest = landed - TURN * Math.round(landed / TURN);
  const since = Math.max(0, shownFor - risen);
  const p = Math.min(1, since / HEADING_SECONDS);
  return (nearest + speed * since) * p * p * (3 - 2 * p);
}

/** これより低い板は画像の面にあるとみなす。ほかの部品はどれもその上にある（画像の幅に対する割合） */
const GROUND = 0.02;
/** 画像の面の板の renderOrder の始まり。周囲の演出のランタン（-2）の後、形の光（-1）やほかの部品（0）の前 */
const LAYER_START = -1.9;
const LAYER_STEP = 0.01;
/** 浮かせた板の、中心の遠近の差。ほかの部品との遠近を変えないよう、順を決めるだけの大きさにする */
const LAYER_LIFT = 1e-5;
const lies = ({ type, tilt, fitImage }) =>
  type !== 'shape' && type !== 'narration' && !fitImage && tilt === 0;
const moves = ({ motion }) => MOTION_SECONDS[motion] !== undefined;
/** 重なりを見るときに足す、出た後の動きでずれる幅（板の長いほうの辺に対する割合） */
const REACH = 0.15;
/** 動きの幅まで含めて重なり得るか。span は板の縦の広がり（幅 1 の単位）。読み込むまでは正方形とみなす */
function touches(a, b) {
  const wide = a.size + b.size;
  const tall = a.size * (a.span ?? 1) + b.size * (b.span ?? 1);
  const reach =
    REACH * (Math.max(a.size, a.size * (a.span ?? 1)) + Math.max(b.size, b.size * (b.span ?? 1)));
  if (a.orbit || b.orbit) {
    // 中心の周りを回る板は、通り道の輪との近さで見る
    const gap = Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y);
    return Math.abs(gap) < Math.hypot(wide, tall) / 2 + reach;
  }
  return Math.abs(a.x - b.x) < wide / 2 + reach && Math.abs(a.y - b.y) < tall / 2 + reach;
}
/** level の高さにある板のうち、spec から重なりがつながる板（並びの順） */
function pileOf(level, spec) {
  const pile = new Set([spec]);
  // 足した板も続けて回る
  for (const board of pile) for (const other of level) if (touches(board, other)) pile.add(other);
  return level.filter((board) => pile.has(board));
}

/**
 * 画像に寝かせた板を、下から順に塗り重ねるときの描く順。塗り重ねなくてよければ null。
 * 同じ高さの板は奥行きが等しいので、中心の遠い順に描くと、動くたびに重なりの上下が入れ替わる。そこで、重なる板の
 * 中に、動く板と、それと同じ高さの板があるときは、並びの順に塗り（color）、奥行きはすべて塗った後で書く（depth）。
 * - 画像の面の板: 何よりも奥なので、renderOrder でほかの部品より先に、低いものから塗る（at は null）
 * - 浮かせた板: 下や奥にも部品があるので、ほかの部品とは遠い順のままにし、同じ高さで重なる板を 1 つのかたまりとして、
 *   いちばん大きい板の中心（at）で比べる。color と depth は、その中心から手前へのずれ
 * 重ならない板は入れない。浮かせた板では、中心の周りを回って遠近が変わる板も入れない
 */
export function layerOrder(parts, spec) {
  const grounded = spec.z <= GROUND;
  const level = parts.filter((other) => {
    if (!lies(other)) return false;
    return grounded ? other.z <= GROUND : other.z === spec.z && !other.orbit;
  });
  if (!level.includes(spec)) return null;
  const pile = pileOf(level, spec).sort((a, b) => a.z - b.z);
  const shaken = (a) => moves(a) && pile.some((b) => b !== a && b.z === a.z);
  if (!pile.some(shaken)) return null;
  if (grounded) {
    const last = pile.findLastIndex((other) => other.z === spec.z);
    return {
      at: null,
      color: LAYER_START + pile.indexOf(spec) * LAYER_STEP,
      depth: LAYER_START + (last + 0.5) * LAYER_STEP,
    };
  }
  const { x, y, z } = pile.reduce((a, b) => (b.size > a.size ? b : a));
  return {
    at: { x, y, z },
    color: pile.indexOf(spec) * LAYER_LIFT,
    depth: pile.length * LAYER_LIFT,
  };
}
