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
/** 出た後の動きの幅（部品の大きさに対する割合・角度・倍率）と、1 回の秒数 */
const FLOAT = { rise: 0.12, seconds: 3.6 };
const BOUNCE = { rise: 0.15, seconds: 0.9 };
const SWAY = { angle: (8 * Math.PI) / 180, seconds: 2.4 };
const PULSE = { grow: 0.1, seconds: 1.8 };

/** 0 から始まり、なめらかに 1 まで上がって戻る */
const swell = (turns) => (1 - Math.cos(turns * TURN)) / 2;

const PERIODS = {
  float: FLOAT.seconds,
  bounce: BOUNCE.seconds,
  sway: SWAY.seconds,
  pulse: PULSE.seconds,
};

/**
 * 並んだ部品の動きがそろわないよう、index 番目の部品の始まりを遅らせる秒数。
 * 1 回の長さに対する割合でずらす（秒でずらすと、1 回の長さに近いずれで、ぴったり重なって見える）。
 * 0.618（黄金比）の倍数の端数は、隣どうしも離れた番号どうしも重ならない
 */
export const motionDelay = (motion, index) => ((index * 0.618) % 1) * (PERIODS[motion] ?? 0);

/**
 * 登場し終えてから seconds 秒の、出た後の動きの姿。止まった姿から始まる。angle は起きている角度（立体は直角）、size は部品の幅。
 * scale 大きさの倍率 / roll 部品の正面の軸まわりの傾き / y・z 置いた所からのずれ。
 * どれも置いた所を中心に動かす（立てた部品では下の端なので、画像に沈まない）。
 * sink は、止まった姿で画像の面より下にある深さ（立体だけ。球やハートは下が沈んでいる）
 */
export function motionPose(motion, seconds, { angle, size, sink = 0 }) {
  const pose = { scale: 1, roll: 0, y: 0, z: 0 };
  if (seconds <= 0) return pose;
  let rise = 0;
  if (motion === 'float') rise = FLOAT.rise * size * swell(seconds / FLOAT.seconds);
  if (motion === 'bounce') {
    const hop = (seconds / BOUNCE.seconds) % 1;
    rise = BOUNCE.rise * size * 4 * hop * (1 - hop);
  }
  if (motion === 'sway') {
    pose.roll = SWAY.angle * Math.sin((seconds / SWAY.seconds) * TURN);
    // 傾いて下がる側の角が、画像に沈む分だけ手前に出す
    return { ...pose, z: (size / 2) * Math.abs(Math.sin(pose.roll)) * Math.sin(angle) };
  }
  if (motion === 'pulse') {
    pose.scale = 1 + PULSE.grow * swell(seconds / PULSE.seconds);
    return { ...pose, z: sink * (pose.scale - 1) };
  }
  return { ...pose, y: rise * Math.cos(angle), z: rise * Math.sin(angle) };
}
