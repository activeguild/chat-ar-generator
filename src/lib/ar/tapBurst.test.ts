import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTapBurst } from '../../../runtime/tap-burst.js';

// three には型定義を入れていないので、文字列で読み込む
const THREE_MODULE: string = 'three';
const THREE = await import(THREE_MODULE);

const RED = 0xd7263d;
const BLUE = 0x1e5ad6;
const PER_BURST = 28;
const facing = new THREE.Quaternion();
/** 物（既定の位置は奥へ 5 m）から distance m 手前にいる人の位置 */
const from = (distance: number, x = 0, y = 0) => new THREE.Vector3(x, y, -5 + distance);
const at = (x: number, y = 0, z = -5) => new THREE.Vector3(x, y, z);

// jsdom の canvas は描けないので、粒の絵を描く呼び出しはすべて受け流す
beforeEach(() => {
  const gradient = { addColorStop: () => {} };
  const context = new Proxy({} as Record<string, unknown>, {
    get: (target, key: string) =>
      target[key] ?? (key.startsWith('create') ? () => gradient : () => {}),
  });
  // 散り方は乱数で決まるので、決まった列に差し替える（たまに落ちるテストにしない）
  let seed = 1;
  vi.spyOn(Math, 'random').mockImplementation(() => {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
});

type Burst = NonNullable<ReturnType<typeof createTapBurst>>;
type Piece = { x: number; y: number; z: number; size: number; color: string };

const make = (type: string, colors = [RED, BLUE]): Burst => {
  const made = createTapBurst(THREE, type, colors);
  if (!made) throw new Error(`${type} を作れない`);
  return made;
};

/** 見えている粒（消えた粒・まだ使っていない粒は大きさ 0） */
function pieces({ object }: Burst): Piece[] {
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const color = new THREE.Color();
  return Array.from({ length: object.count }, (_, i) => {
    object.getMatrixAt(i, matrix);
    position.setFromMatrixPosition(matrix);
    // decompose は大きさ 0 の行列でも 1 を返すので、列の長さから読む
    const size = matrix.getMaxScaleOnAxis();
    object.getColorAt(i, color);
    return { ...position, size, color: `#${color.getHexString()}` };
  }).filter((p) => p.size > 1e-6);
}

/** 先頭の粒の向き */
function rotationOf({ object }: Burst) {
  const matrix = new THREE.Matrix4();
  object.getMatrixAt(0, matrix);
  const rotation = new THREE.Quaternion();
  matrix.decompose(new THREE.Vector3(), rotation, new THREE.Vector3());
  return rotation;
}

function run(burst: Burst, seconds: number, viewer = from(5)) {
  for (let t = 0; t < seconds - 1e-9; t += 0.05) burst.update(0.05, facing, viewer);
}

const spread = (list: Piece[], center = at(0)) =>
  list.reduce((sum, p) => sum + Math.hypot(p.x - center.x, p.y - center.y, p.z - center.z), 0) /
  list.length;
const meanSize = (list: Piece[]) => list.reduce((sum, p) => sum + p.size, 0) / list.length;

describe('createTapBurst（押したときの演出。ar360-tap-burst.md）', () => {
  it.each([
    ['hearts', 2],
    ['stars', 2],
    ['sparkle', 2],
    ['notes', 2],
    ['confetti', 0],
    ['petals', 0],
  ])('%s は、奥行きを書かないなら周囲の演出のホタル（描く順 1）の後に描く', (type, order) => {
    expect(make(type).object.renderOrder).toBe(order);
  });

  it.each([undefined, 'none'])('%s のときは作らない（R1）', (type) => {
    expect(createTapBurst(THREE, type, [RED])).toBeNull();
  });

  it.each(['confetti', 'sparkle', 'hearts', 'stars', 'petals', 'notes'])(
    '%s は、押すまで何も出ず、押した物の周りに弾けて 2 秒以内に消える。もう一度押すとまた出る（R2）',
    (type) => {
      const burst = make(type);
      run(burst, 0.1);
      expect(pieces(burst)).toEqual([]);
      const center = at(3, 1);
      burst.burst(center, RED, 1, from(5, 3, 1));
      run(burst, 0.05);
      const early = pieces(burst);
      expect(early).toHaveLength(PER_BURST);
      run(burst, 0.35);
      const later = pieces(burst);
      expect(spread(later, center)).toBeGreaterThan(spread(early, center) + 0.2);
      // 左右・上下のどちらにも散る
      expect(Math.min(...later.map((p) => p.x))).toBeLessThan(center.x);
      expect(Math.max(...later.map((p) => p.x))).toBeGreaterThan(center.x);
      expect(Math.min(...later.map((p) => p.y))).toBeLessThan(center.y);
      expect(Math.max(...later.map((p) => p.y))).toBeGreaterThan(center.y);
      run(burst, 1.6);
      expect(pieces(burst)).toEqual([]);
      burst.burst(center, RED, 1, from(5, 3, 1));
      run(burst, 0.05);
      expect(pieces(burst)).toHaveLength(PER_BURST);
    },
  );

  it('粒は、広がった後に落ちながら小さくなる（R2）', () => {
    const burst = make('confetti');
    burst.burst(at(0), RED, 1, from(5));
    const height = () => pieces(burst).reduce((sum, p) => sum + p.y, 0) / PER_BURST;
    run(burst, 0.4);
    const [high, size] = [height(), meanSize(pieces(burst))];
    run(burst, 0.6);
    // 命の一番短い粒でも 1.1 秒あるので、ここではまだ全部見えている
    expect(pieces(burst)).toHaveLength(PER_BURST);
    expect(height()).toBeLessThan(high - 0.2);
    expect(meanSize(pieces(burst))).toBeLessThan(size * 0.8);
  });

  it('続けて押すと重ねて出し、多すぎる分は古い粒から入れ替える（R2・決定 6）', () => {
    const burst = make('hearts');
    for (let i = 0; i < 2; i++) burst.burst(at(i), RED, 1, from(5, i));
    run(burst, 0.05);
    expect(pieces(burst)).toHaveLength(PER_BURST * 2);
    for (let i = 0; i < 10; i++) burst.burst(at(50), RED, 1, from(5, 50));
    run(burst, 0.05);
    const shown = pieces(burst);
    expect(shown).toHaveLength(PER_BURST * 8);
    expect(shown.every((p) => p.x > 25)).toBe(true);
  });

  it('紙吹雪は、置いた物すべての色と白を混ぜる（R4）', () => {
    const burst = make('confetti');
    burst.burst(at(0), RED, 1, from(5));
    run(burst, 0.05);
    expect(new Set(pieces(burst).map((p) => p.color))).toEqual(
      new Set(['#d7263d', '#1e5ad6', '#ffffff']),
    );
  });

  it.each(['sparkle', 'hearts', 'stars', 'notes'])(
    '%s は、押した物の色と、その少し明るい色だけにする（R4）',
    (type) => {
      const burst = make(type);
      burst.burst(at(0), BLUE, 1, from(5));
      run(burst, 0.05);
      const colors = [...new Set(pieces(burst).map((p) => p.color))];
      expect(colors).toHaveLength(2);
      expect(colors).toContain('#1e5ad6');
      const light = new THREE.Color(colors.find((c) => c !== '#1e5ad6'));
      const base = new THREE.Color(BLUE);
      expect(light.r).toBeGreaterThan(base.r);
      expect(light.g).toBeGreaterThan(base.g);
      // 青のまま（赤が青を超えない）
      expect(light.b).toBeGreaterThan(light.r);
    },
  );

  it('遠い物・大きい物では、広がりも粒も大きくする（R5）', () => {
    const shown = (distance: number, size = 1) => {
      const burst = make('hearts');
      burst.burst(at(0), RED, size, from(distance));
      run(burst, 0.3);
      const list = pieces(burst);
      return { spread: spread(list), piece: meanSize(list) };
    };
    const [middle, far, small] = [shown(5), shown(20), shown(5, 0.2)];
    const [big, plain] = [shown(8, 3), shown(8)];
    expect(far.piece / middle.piece).toBeGreaterThan(3);
    expect(far.piece / middle.piece).toBeLessThan(5);
    // 出始めの位置（物の表面）は距離で変わらないので、広がりは粒の大きさほどは伸びない
    expect(far.spread / middle.spread).toBeGreaterThan(2);
    // 物の中に隠れないように広がり、物に見合う大きさの粒にする
    expect(big.spread / plain.spread).toBeGreaterThan(1.5);
    expect(big.piece / plain.piece).toBeGreaterThan(1.6);
    // 小さい物でも見えるように、大きさ 1 の物より小さくしない
    expect(small.piece / middle.piece).toBeGreaterThan(0.8);
  });

  it.each([
    { distance: 1, size: 1, above: 0 },
    { distance: 1, size: 1, above: 0, kind: 'notes', wide: 0.26 },
    { distance: 1.5, size: 1, above: 0 },
    { distance: 1, size: 0.2, above: 0 },
    { distance: 3, size: 3, above: 0 },
    // 頭の上の大きい物。落ちてくる粒が目の前を通る
    { distance: 0.2, size: 3, above: 2.5 },
  ])(
    '近い物（$distance m・大きさ $size / 高さ $above m）から出ても、粒が目の前まで来て画面をふさがない（R5。$kind）',
    ({ distance, size, above, kind = 'hearts', wide = 0.24 }) => {
      const viewer = from(distance, 0, -above);
      // 落ちる速さは紙吹雪が一番速い
      const [type, width] = above ? ['confetti', 0.15] : [kind, wide];
      let widest = 0;
      for (let k = 0; k < 120; k++) {
        const burst = make(type as string);
        burst.burst(at(0), RED, size, viewer);
        for (let t = 0; t < 1.7; t += 0.05) {
          burst.update(0.05, facing, viewer);
          for (const p of pieces(burst)) {
            const away = Math.hypot(p.x - viewer.x, p.y - viewer.y, p.z - viewer.z);
            widest = Math.max(widest, (p.size * (width as number)) / away);
          }
        }
      }
      // 粒の幅が、粒までの距離の 1/3（見かけで約 19 度）を超えない
      expect(widest).toBeGreaterThan(0);
      expect(widest).toBeLessThan(1 / 3);
    },
  );

  it('弾けた後に見る人が粒の中へ歩いて入っても、目の前の粒は縮める。離れれば元の大きさに戻す（R5）', () => {
    const burst = make('hearts');
    burst.burst(at(0), RED, 1, from(5));
    run(burst, 0.3);
    const [first] = pieces(burst);
    if (!first) throw new Error('粒が出ていない');
    const sizeFrom = (viewer: unknown) => {
      burst.update(0, facing, viewer);
      return pieces(burst).find((p) => p.x === first.x && p.y === first.y)?.size;
    };
    const near = new THREE.Vector3(first.x, first.y, first.z + 0.2);
    expect(sizeFrom(near)).toBeCloseTo(0.2, 5);
    expect(sizeFrom(from(5))).toBeCloseTo(first.size, 5);
  });

  it.each(['sparkle', 'hearts', 'stars', 'notes'])(
    '%s は、見る人から遠い粒から順に描く。色は粒に付いたまま変わらない',
    (type) => {
      const burst = make(type);
      burst.burst(at(0), RED, 1, from(5));
      burst.burst(at(1), BLUE, 1, from(5));
      const colorOf = () => new Map(pieces(burst).map((p) => [`${p.x},${p.y},${p.z}`, p.color]));
      const distances = (viewer: { x: number; y: number; z: number }) =>
        pieces(burst).map((p) => Math.hypot(p.x - viewer.x, p.y - viewer.y, p.z - viewer.z));
      run(burst, 0.3);
      const before = colorOf();
      // 反対側に回り込むと、描く順も入れ替わる
      for (const viewer of [from(5), from(-5)]) {
        burst.update(0, facing, viewer);
        const shown = distances(viewer);
        expect(shown).toHaveLength(PER_BURST * 2);
        expect(shown).toEqual(shown.toSorted((a, b) => b - a));
        expect(colorOf()).toEqual(before);
      }
    },
  );

  it.each(['hearts', 'notes'])('%s は、見る人に正対させる', (type) => {
    const turned = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 1);
    const burst = make(type);
    burst.burst(at(0), RED, 1, from(5));
    burst.update(0.05, turned, from(5));
    expect(rotationOf(burst).angleTo(turned)).toBeCloseTo(0, 4);
  });

  it('桜の花びらは、押した物・置いた物の色に関わらず、桜色の 3 色だけにする（ar360-tap-petals-notes.md の R3）', () => {
    const burst = make('petals', [BLUE]);
    burst.burst(at(0), BLUE, 1, from(5));
    run(burst, 0.05);
    const colors = [...new Set(pieces(burst).map((p) => p.color))];
    expect(colors.toSorted()).toEqual(['#ff8fab', '#ffb7c5', '#ffd9e2']);
  });

  it('桜の花びらは、回りながら、紙吹雪よりゆっくり落ちる。音符はほとんど落ちない（ar360-tap-petals-notes.md の R3・R4）', () => {
    const fall = (type: string) => {
      const burst = make(type);
      burst.burst(at(0), RED, 1, from(5));
      run(burst, 0.4);
      const height = () => pieces(burst).reduce((sum, p) => sum + p.y, 0) / PER_BURST;
      const [high, before] = [height(), rotationOf(burst)];
      run(burst, 0.6);
      return { down: high - height(), turned: rotationOf(burst).angleTo(before) };
    };
    const [petals, confetti, notes] = [fall('petals'), fall('confetti'), fall('notes')];
    expect(petals.down).toBeGreaterThan(0.05);
    expect(petals.down).toBeLessThan(confetti.down * 0.7);
    expect(petals.turned).toBeGreaterThan(0.3);
    // 音符はほとんど落ちない（同 R4）
    expect(Math.abs(notes.down)).toBeLessThan(confetti.down * 0.2);
  });
});
