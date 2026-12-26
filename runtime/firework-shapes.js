// 花火の開き方と昇る道筋（docs/specs/firework-shapes.md）。360 度と画像トラッキングで使う。three.js は呼び出し側から受け取る

/** 地平線の近くから昇って、開くまでの秒数 */
export const RISE_SECONDS = 0.8;
// 昇り始めは開く所のこれだけ下。押してから画面に入るまでが長くならず、地面からは出てこない高さ
const RISE_ANGLE = (40 * Math.PI) / 180;
const RISE_LOWEST = (2 * Math.PI) / 180;
// 見ている向きがこれより高いと、空の上が画面のどちらになるかが少しの違いで大きく変わるので、画面の上に合わせる（65 度）
const NEAR_TOP = Math.sin((65 * Math.PI) / 180);

// 球の上にかたよりなく点を置く角度（黄金角）
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

const COLORS = [0xf2a541, 0x2ec4b6, 0xe85d75, 0xf4d35e, 0xc77dff, 0x7ae0ff, 0xff8c42];
// 打ち上げ花火の見慣れた色
const OWN_COLORS = { heart: 0xe85d75, willow: 0xf4d35e };
// 6 発を 1 組にする。1 発ずつくじで決めると、数発しか上げない人に丸しか出ないことがある
const SET = ['round', 'round', 'ring', 'willow', 'heart', 'star'];

/** 0〜1 を、線の太さの分だけ 1 から内側へ散らす */
const near1 = (random, spread) => 1 - random() * spread;

/** 球の上の、かたよりの無い向き */
function anyDirection(random) {
  const u = random() * 2 - 1;
  const a = random() * Math.PI * 2;
  const r = Math.sqrt(1 - u * u);
  return [r * Math.cos(a), u, r * Math.sin(a)];
}

/** 平らな絵の粒。線が 1 本に見えないよう、奥行きにわずかに散らす */
function flat(x, y, random) {
  const k = near1(random, 0.06);
  return [x * k, y * k, (random() - 0.5) * 0.1];
}

// 粒の飛ぶ向きと速さ。画面の右・上・手前を x・y・z とし、いちばん外が 1 になる
const SHAPES = {
  round: (random) =>
    Array.from({ length: 220 }, () => {
      const k = near1(random, 0.25);
      return anyDirection(random).map((v) => v * k);
    }),
  ring: (random) => {
    // 毎回違う傾きに見せる。50 度より傾けると、線につぶれて輪に見えない
    const tilt = random() * (Math.PI / 3.6);
    const turn = random() * Math.PI * 2;
    return Array.from({ length: 150 }, (_, i) => {
      const a = (i / 150) * Math.PI * 2;
      const k = near1(random, 0.06);
      const across = Math.sin(a) * Math.cos(tilt);
      return [
        (Math.cos(a) * Math.cos(turn) - across * Math.sin(turn)) * k,
        (Math.cos(a) * Math.sin(turn) + across * Math.cos(turn)) * k,
        Math.sin(a) * Math.sin(tilt) * k,
      ];
    });
  },
  willow: (random) => {
    const turn = random() * Math.PI * 2;
    // 向きをくじで決めると筋が固まるので、球の上に同じ間隔で置く。
    // 同じ向きに速さの違う粒を並べると、尾を引いた筋に見える
    return Array.from({ length: 42 }, (_, n) => {
      const u = 1 - (2 * n + 1) / 42;
      const a = turn + n * GOLDEN_ANGLE;
      const r = Math.sqrt(1 - u * u);
      // 下向きの筋は短くする（垂れる分と合わさると、低い空では地面まで落ちて見える）
      const k = near1(random, 0.2) * (1 + 0.5 * Math.min(0, u));
      return [r * Math.cos(a) * k, u * k, r * Math.sin(a) * k];
    }).flatMap((ray) => Array.from({ length: 7 }, (_, i) => ray.map((v) => v * (1 - i * 0.09))));
  },
  heart: (random) =>
    Array.from({ length: 200 }, (_, i) => {
      const a = (i / 200) * Math.PI * 2;
      const x = 16 * Math.sin(a) ** 3;
      const y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
      return flat(x / 17.1, y / 17.1, random);
    }),
  star: (random) =>
    Array.from({ length: 200 }, (_, i) => {
      // 外の角と内の角を交互に、直線で結ぶ
      const at = i / 20;
      const corner = (n) => {
        const a = Math.PI / 2 + (n * Math.PI) / 5;
        const r = n % 2 === 0 ? 0.99 : 0.45;
        return [Math.cos(a) * r, Math.sin(a) * r];
      };
      const from = corner(Math.floor(at));
      const to = corner(Math.floor(at) + 1);
      const k = at % 1;
      return flat(from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k, random);
    }),
};

/** 消えるまでの長さと落ちる強さ。360 度・画像トラッキングのそれぞれの基準に対する倍率 */
function lasting(shape, speed, random) {
  // 先の粒ほど強く落とすと、筋がまっすぐなままでなく、弓なりに垂れる
  if (shape === 'willow') return { life: 1.35 + random() * 0.35, fall: 1 + 0.9 * speed ** 2 };
  if (shape === 'round') return { life: 0.7 + random() * 0.6, fall: 1 };
  // 形のある花火は、粒がそろって消えるほうが形が崩れて見えない
  return { life: 0.9 + random() * 0.3, fall: 1 };
}

/** 花火 1 発分の粒 */
export function fireworkSparks(shape, random) {
  return SHAPES[shape](random).map(([x, y, z]) => ({
    x,
    y,
    z,
    ...lasting(shape, Math.hypot(x, y, z), random),
  }));
}

/**
 * 上げるたびに、次の花火（形・色・粒）を渡す。chosen は選んだ色（#RRGGBB。docs/specs/firework-colors.md）で、
 * くじにすると数発しか上げない人に 1 色しか出ないことがあるので、書いた順に使う。空なら 7 色から選ぶ
 */
export function createFireworks(random = Math.random, chosen = []) {
  const picked = chosen.map((color) => Number.parseInt(color.slice(1), 16));
  let shots = 0;
  let rest = [];
  return {
    next() {
      if (rest.length === 0) rest = [...SET];
      const [shape] = rest.splice(Math.floor(random() * rest.length), 1);
      const color =
        picked.length > 0
          ? picked[shots % picked.length]
          : (OWN_COLORS[shape] ?? COLORS[Math.floor(random() * COLORS.length)]);
      shots += 1;
      return { shape, color, sparks: fireworkSparks(shape, random) };
    },
  };
}

/**
 * dir の向きに見える花火を、正しい上下で開くための、右・上・手前の向き。
 * view は押したときのカメラの向き。上は花火の所ではなく、見ている向き（画面の中央）で決める。
 * 見上げた画面の端では、花火の所の空の上が、画面の上から大きく傾くため。渡さなければ（見ていない所で開く花火）空の上に合わせる
 */
export function burstAxes(THREE, dir, view) {
  const up = new THREE.Vector3(0, 1, 0);
  if (view) {
    const gaze = new THREE.Vector3(0, 0, -1).applyQuaternion(view);
    if (gaze.y > NEAR_TOP) up.applyQuaternion(view);
    // スマホの傾き（横に傾けて持つ）は入れない
    else up.addScaledVector(gaze, -gaze.y);
  }
  up.addScaledVector(dir, -up.dot(dir)).normalize();
  const toward = dir.clone().negate();
  return { right: new THREE.Vector3().crossVectors(up, toward), up, toward };
}

/**
 * 昇っている花火の向き（t は 0〜1）。見る人から同じ距離のまま、真下（up の逆）から dir へ昇る。
 * 地面からまっすぐ上げると、真上の花火で筋が目の前を通り、粒が画面いっぱいになる
 */
export function riseDirection(dir, up, t) {
  const below = Math.min(RISE_ANGLE, Math.asin(Math.min(1, dir.y)) - RISE_LOWEST) * (1 - t) ** 2;
  return dir.clone().multiplyScalar(Math.cos(below)).addScaledVector(up, -Math.sin(below));
}
