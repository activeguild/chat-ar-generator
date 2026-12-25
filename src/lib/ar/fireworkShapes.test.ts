import { describe, expect, it } from 'vitest';
import {
  burstAxes,
  createFireworks,
  fireworkSparks,
  RISE_SECONDS,
  riseDirection,
} from '../../../runtime/firework-shapes.js';

// three には型定義を入れていないので、文字列で読み込む
const THREE_MODULE: string = 'three';
const THREE = await import(THREE_MODULE);

type Spark = { x: number; y: number; z: number; life: number; fall: number };

const DEG = Math.PI / 180;
/** 同じ並びを返す、決まった乱数（0 以上 1 未満） */
const seeded = (seed = 1) => {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
};
const sparksOf = (shape: string): Spark[] => fireworkSparks(shape, seeded());
const length = ({ x, y, z }: Spark) => Math.hypot(x, y, z);
/** 正面から見た粒の広がりのうち、角度（度。右が 0、上が 90）のまわりで、いちばん外の粒までの距離 */
const reach = (sparks: Spark[], degrees: number) =>
  Math.max(
    ...sparks
      .filter(({ x, y }) => {
        const gap = Math.atan2(y, x) / DEG - degrees;
        return Math.abs(((((gap + 180) % 360) + 360) % 360) - 180) < 6;
      })
      .map(({ x, y }) => Math.hypot(x, y)),
  );
const direction = (az: number, el: number) =>
  new THREE.Vector3(
    Math.sin(az * DEG) * Math.cos(el * DEG),
    Math.sin(el * DEG),
    -Math.cos(az * DEG) * Math.cos(el * DEG),
  );
const elevation = (d: { y: number }) => Math.asin(d.y) / DEG;

describe('createFireworks（花火の開き方。firework-shapes.md の R1・R2）', () => {
  it.each([1, 2, 3, 4, 5])(
    '6 発ごとに、丸が 2 発、輪・しだれ・ハート・星が 1 発ずつ出る（乱数 %i）',
    (seed) => {
      const fireworks = createFireworks(seeded(seed));
      for (let set = 0; set < 3; set++) {
        const shapes = Array.from({ length: 6 }, () => fireworks.next().shape);
        expect(shapes.sort()).toEqual(['heart', 'ring', 'round', 'round', 'star', 'willow']);
      }
    },
  );

  it('順番は組ごとに混ぜる', () => {
    const fireworks = createFireworks(seeded());
    const orders = Array.from({ length: 4 }, () =>
      Array.from({ length: 6 }, () => fireworks.next().shape).join(),
    );
    expect(new Set(orders).size).toBeGreaterThan(1);
  });

  it('ハートは赤、しだれは金に決め、ほかは 7 色から選ぶ', () => {
    const colors: Record<string, Set<number>> = {};
    const fireworks = createFireworks(seeded());
    for (let i = 0; i < 300; i++) {
      const { shape, color } = fireworks.next();
      colors[shape] = (colors[shape] ?? new Set()).add(color);
    }
    const seven = [0xf2a541, 0x2ec4b6, 0xe85d75, 0xf4d35e, 0xc77dff, 0x7ae0ff, 0xff8c42].sort();
    expect([...(colors.heart ?? [])]).toEqual([0xe85d75]);
    expect([...(colors.willow ?? [])]).toEqual([0xf4d35e]);
    for (const shape of ['round', 'ring', 'star']) {
      expect([...(colors[shape] ?? [])].sort()).toEqual(seven);
    }
  });

  it('開くたびに、その形の粒を渡す', () => {
    const { shape, sparks } = createFireworks(seeded()).next();
    expect(sparks).toHaveLength(sparksOf(shape).length);
  });
});

describe('fireworkSparks（粒の飛ぶ向きと速さ。画面の右・上・手前を x・y・z とする）', () => {
  it.each(['round', 'ring', 'willow', 'heart', 'star'])(
    '%s は 300 個までの粒で、いちばん外でも速さ 1 を超えない',
    (shape) => {
      const sparks = sparksOf(shape);
      expect(sparks.length).toBeGreaterThan(100);
      expect(sparks.length).toBeLessThanOrEqual(300);
      // 1 をわずかに超えるのは、足し算の丸め
      expect(Math.max(...sparks.map(length))).toBeLessThanOrEqual(1.000001);
      expect(Math.max(...sparks.map(length))).toBeGreaterThan(0.9);
    },
  );

  it('丸は、どの向きにも広がる球になる', () => {
    const sparks = sparksOf('round');
    for (const axis of ['x', 'y', 'z'] as const) {
      expect(Math.max(...sparks.map((s) => s[axis]))).toBeGreaterThan(0.8);
      expect(Math.min(...sparks.map((s) => s[axis]))).toBeLessThan(-0.8);
    }
    expect(Math.min(...sparks.map(length))).toBeGreaterThan(0.7);
  });

  it('輪は、中の空いた薄い円で、見る人の方へ半分より開いて向く', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const sparks: Spark[] = fireworkSparks('ring', seeded(seed));
      expect(Math.min(...sparks.map(length))).toBeGreaterThan(0.9);
      // どの向きの直径も、縦横のどちらにも 0.5 より広がって見える（線につぶれない）
      for (const degrees of [0, 45, 90, 135]) expect(reach(sparks, degrees)).toBeGreaterThan(0.5);
    }
  });

  it('しだれは、ほかの形より長く残って大きく垂れ、筋に見えるよう速さの違う粒を同じ向きに並べる', () => {
    const willow = sparksOf('willow');
    const round = sparksOf('round');
    expect(Math.min(...willow.map((s) => s.life))).toBeGreaterThan(
      Math.max(...round.map((s) => s.life)),
    );
    expect(Math.min(...willow.map((s) => s.fall))).toBeGreaterThan(
      Math.max(...round.map((s) => s.fall)),
    );
    // 弓なりに垂れるよう、先の粒ほど強く落ちる
    const byLength = [...willow].sort((a, b) => length(a) - length(b));
    expect(byLength.at(-1)?.fall).toBeGreaterThan((byLength[0]?.fall ?? 0) * 1.5);
    const rays = new Map<string, number>();
    for (const s of willow) {
      const key = [s.x, s.y, s.z].map((v) => (v / length(s)).toFixed(3)).join();
      rays.set(key, (rays.get(key) ?? 0) + 1);
    }
    expect(Math.min(...rays.values())).toBeGreaterThanOrEqual(5);
  });

  it('しだれは、低い空（高さ 20 度）で開いても、地平線より下へほとんど落ちない（360 度の速さ・重さで進めて見る）', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const lowest = fireworkSparks('willow', seeded(seed)).map((spark: Spark) => {
        let y = 30 * Math.sin(20 * DEG);
        let v = spark.y * 9;
        for (let t = 0; t < spark.life * 2; t += 1 / 30) {
          v = v * 0.35 ** (1 / 30) - (2.2 * spark.fall) / 30;
          y += v / 30;
        }
        return y;
      });
      // 30 m 先の 3 度下
      expect(Math.min(...lowest)).toBeGreaterThan(-30 * Math.sin(3 * DEG));
    }
  });

  it('ハートは、上の真ん中がくぼみ、下がとがり、左右が同じ広さになる', () => {
    const heart = sparksOf('heart');
    expect(reach(heart, 90)).toBeLessThan(reach(heart, 55) * 0.7);
    expect(reach(heart, -90)).toBeGreaterThan(0.9);
    expect(reach(heart, -45)).toBeLessThan(0.8);
    expect(reach(heart, 0)).toBeCloseTo(reach(heart, 180), 1);
    expect(Math.max(...heart.map((s) => Math.abs(s.z)))).toBeLessThan(0.1);
  });

  it('星は、上に 1 つとがった五角の星の輪郭になる', () => {
    const star = sparksOf('star');
    for (const tip of [90, 18, -54, -126, 162]) {
      expect(reach(star, tip)).toBeGreaterThan(0.9);
      expect(reach(star, tip + 36)).toBeLessThan(0.6);
    }
    expect(Math.max(...star.map((s) => Math.abs(s.z)))).toBeLessThan(0.1);
  });
});

/** 方角 az 度・高さ el 度を見ているカメラ。roll は画面の傾き（度） */
const looking = (az: number, el: number, roll = 0, aspect = 0.55) => {
  const camera = new THREE.PerspectiveCamera(60, aspect, 0.1, 100);
  camera.rotation.set(el * DEG, -az * DEG, roll * DEG, 'YXZ');
  camera.updateMatrixWorld();
  return camera;
};
/** 画面の（x・y）（中央が 0、端が ±1）の向き */
const pointed = (camera: ReturnType<typeof looking>, x: number, y: number) =>
  new THREE.Vector3(x, y, 0.5).unproject(camera).normalize();
/** 向き d が画面のどこに見えるか（x は y と同じ長さの単位にそろえる） */
const onScreen = (camera: ReturnType<typeof looking>, d: unknown) => {
  const p = new THREE.Vector3().copy(d).multiplyScalar(30).project(camera);
  return { x: p.x * camera.aspect, y: p.y };
};

describe('burstAxes（開く向き。R3）', () => {
  const cross = (axes: { right: unknown; up: unknown }) =>
    new THREE.Vector3().crossVectors(axes.right, axes.up);

  it.each([
    [0, 20, 30],
    [90, 45, 30],
    [180, 7, 0],
    [-120, 64, 64],
  ])('方角 %i 度・高さ %i 度では、スマホを傾けて持っていても、空の上を上にする', (az, el, gaze) => {
    const dir = direction(az, el);
    for (const roll of [0, 30, 90, -90]) {
      const { right, up, toward } = burstAxes(THREE, dir, looking(az, gaze, roll).quaternion);
      expect(toward.distanceTo(dir.clone().negate())).toBeCloseTo(0, 6);
      expect(right.y).toBeCloseTo(0, 6);
      expect(up.y).toBeGreaterThan(0);
      // 裏返らない（右 × 上 = 手前）
      expect(cross({ right, up }).distanceTo(toward)).toBeCloseTo(0, 6);
    }
  });

  // 画面の端では、見上げていても押した所の高さは 60 度ほどまで下がる
  it.each(
    [90, 80, 66, 64, 45, 31, 10].flatMap((el) =>
      [0.55, 1.8, 3.15].map((aspect) => [el, aspect] as const),
    ),
  )(
    '高さ %i 度を見て画面のどこを押しても、画面の上を上にして、下から昇る（縦横比 %f）',
    (el, aspect) => {
      const camera = looking(40, el, 0, aspect);
      for (const [x, y] of [-0.95, 0, 0.95].flatMap((x) => [-0.95, 0, 0.95].map((y) => [x, y]))) {
        const dir = pointed(camera, x as number, y as number);
        // 花火は低い空と地面では上がらない
        if (dir.y <= 0.12) continue;
        const { right, up, toward } = burstAxes(THREE, dir, camera.quaternion);
        const at = onScreen(camera, dir);
        // とがった方（−up）が、画面の真下を向く
        const tip = onScreen(camera, dir.clone().addScaledVector(up, -0.05).normalize());
        expect(Math.abs(at.x - tip.x)).toBeLessThan((at.y - tip.y) * 0.1);
        expect(onScreen(camera, riseDirection(dir, up, 0.7)).y).toBeLessThan(at.y);
        expect(cross({ right, up }).distanceTo(toward)).toBeCloseTo(0, 6);
        for (const axis of [right, up, toward]) expect(axis.length()).toBeCloseTo(1, 6);
      }
    },
  );

  it('カメラの向きを渡さない花火（締めの連発）は、空の上を上にする', () => {
    const { right, up } = burstAxes(THREE, direction(180, 20));
    expect(up.distanceTo(direction(0, 70))).toBeCloseTo(0, 6);
    expect(right.y).toBeCloseTo(0, 6);
  });

  it('渡した向きを書き換えない', () => {
    const dir = direction(30, 30);
    const before = dir.clone();
    burstAxes(THREE, dir, looking(0, 80).quaternion);
    expect(dir.equals(before)).toBe(true);
  });
});

describe('riseDirection（昇る道筋。R4）', () => {
  const at = (dir: unknown, t: number, camera = looking(0, 0)) =>
    riseDirection(dir, burstAxes(THREE, dir, camera.quaternion).up, t);

  it('約 0.8 秒で昇る', () => {
    expect(RISE_SECONDS).toBeCloseTo(0.8, 5);
  });

  it.each([
    [0, 60, 20],
    [135, 42, 2],
    [-90, 41, 2],
    [10, 30, 2],
    [0, 7, 2],
  ])('方角 %i 度・高さ %i 度の花火は、真下の高さ %i 度から昇って、開く所に着く', (az, el, from) => {
    const dir = direction(az, el);
    expect(at(dir, 0).distanceTo(direction(az, from))).toBeCloseTo(0, 5);
    expect(at(dir, 1).distanceTo(dir)).toBeCloseTo(0, 5);
    let last = -1;
    let lastStep = Number.POSITIVE_INFINITY;
    for (let k = 0; k <= 10; k++) {
      const d = at(dir, k / 10);
      expect(d.length()).toBeCloseTo(1, 6);
      // 上へ、だんだんゆっくり昇る
      expect(elevation(d)).toBeGreaterThan(last);
      if (k > 0) {
        expect(elevation(d) - last).toBeLessThan(lastStep);
        lastStep = elevation(d) - last;
      }
      last = elevation(d);
    }
  });

  it('ほぼ真上の花火は、真上を通り過ぎた所でも、画面の下から昇る', () => {
    // 北を向いて真上近くを見上げ、画面の上のほう（真上を 5 度過ぎた南の空）を押した
    const camera = looking(0, 80);
    const dir = direction(180, 85);
    expect(at(dir, 0, camera).distanceTo(direction(0, 55))).toBeCloseTo(0, 5);
    expect(at(dir, 1, camera).distanceTo(dir)).toBeCloseTo(0, 5);
  });
});
