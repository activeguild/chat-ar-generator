// 花火の開き方と昇る道筋（docs/specs/firework-shapes.md）。360 度と画像トラッキングで使う。three.js は呼び出し側から受け取る

/** 地平線の近くから昇って、開くまでの秒数 */
export const RISE_SECONDS = 0.8;
// 昇り始めは開く所のこれだけ下。押してから画面に入るまでが長くならず、地面からは出てこない高さ
const RISE_ANGLE = (40 * Math.PI) / 180;
const RISE_LOWEST = (2 * Math.PI) / 180;
// 真上に近い所では「空の上」が横倒しに近づき、少しの違いで向きが大きく変わるので、画面の上に合わせる。
// 見上げているときは、画面の端の花火も合わせる（端では花火の高さが 60 度ほどまで下がるので、花火の高さだけでは決められない）
const NEAR_TOP = Math.sin((65 * Math.PI) / 180);
const LOOKING_UP = Math.sin((30 * Math.PI) / 180);
// 見ている向きから 60 度以内を、画面の中とみなす。外では、画面の上が花火の向きと重なって決まらないことがある
const IN_VIEW = 0.5;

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
      const k = near1(random, 0.2);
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
  if (shape === 'willow') return { life: 1.5 + random() * 0.6, fall: 1.1 + 2 * speed ** 2 };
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

/** 上げるたびに、次の花火（形・色・粒）を渡す */
export function createFireworks(random = Math.random) {
  let rest = [];
  return {
    next() {
      if (rest.length === 0) rest = [...SET];
      const [shape] = rest.splice(Math.floor(random() * rest.length), 1);
      const color = OWN_COLORS[shape] ?? COLORS[Math.floor(random() * COLORS.length)];
      return { shape, color, sparks: fireworkSparks(shape, random) };
    },
  };
}

/** dir の向きに見える花火を、見る人の方へ正しい上下で開くための、右・上・手前の向き。view はカメラの向き */
export function burstAxes(THREE, dir, view) {
  const toward = dir.clone().negate();
  const looking = new THREE.Vector3(0, 0, -1).applyQuaternion(view);
  const high = dir.y > NEAR_TOP || looking.y > LOOKING_UP;
  const up = new THREE.Vector3(0, 1, 0);
  if (high && looking.dot(dir) > IN_VIEW) up.applyQuaternion(view);
  up.addScaledVector(dir, -up.dot(dir)).normalize();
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
