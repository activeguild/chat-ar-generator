import { describe, expect, it } from 'vitest';
import { createPartHand, PICK_SECONDS } from '../../../runtime/pick-up.js';

// three には型定義を入れていないので、文字列で読み込む
const THREE_MODULE: string = 'three';
const THREE = await import(THREE_MODULE);

const DEG = Math.PI / 180;
const FRAME = 1 / 60;
const TAKE_FRAMES = Math.ceil(PICK_SECONDS / FRAME);

/** 斜め上から見た画像の上に立ち、1 秒に speed 度ずつ向きを変える車と、それを手に取る手 */
function setup(startDeg: number, speed: number) {
  const camera = new THREE.PerspectiveCamera(50, 390 / 844, 0.01, 100);
  const anchor = new THREE.Group();
  anchor.position.set(0, 0, -3);
  anchor.rotation.x = -50 * DEG;
  const body = new THREE.Group();
  body.rotation.x = 90 * DEG;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.15, 0.2), new THREE.MeshBasicMaterial());
  body.add(mesh);
  anchor.add(body);
  const part = { spec: { type: 'shape' }, settled: true, place: { body, meshes: [mesh] } };
  const hand = createPartHand(THREE, {
    camera,
    anchor,
    dock: document.createElement('div'),
    instant: false,
  });
  mesh.rotation.y = startDeg * DEG;
  hand.take(part);
  const copy = hand.scene.children.at(-1);
  const before = copy.quaternion.clone();
  /** frames コマ進め、手に取った物の向きの、隣のコマとの差の最大（度）を返す */
  const run = (frames: number) => {
    let most = 0;
    for (let i = 0; i < frames; i += 1) {
      mesh.rotation.y += speed * DEG * FRAME;
      hand.update(FRAME);
      most = Math.max(most, before.angleTo(copy.quaternion) / DEG);
      before.copy(copy.quaternion);
    }
    return most;
  };
  /** 画像の上の物と、手に取った物の向きの差（度） */
  const gap = () => {
    mesh.updateWorldMatrix(true, false);
    return mesh.getWorldQuaternion(new THREE.Quaternion()).angleTo(copy.quaternion) / DEG;
  };
  return { hand, anchor, body, copy, run, gap };
}

const STARTS = Array.from({ length: 360 }, (_, deg) => deg);

describe('createPartHand（向きが変わり続ける物を手に取る。part-pick-up.md の R2・R4）', () => {
  it.each([18, 36, 72])(
    '1 秒に %i 度向きが変わる物を、どの向きで取っても戻しても、途中で反対側へ跳ねない',
    (speed) => {
      for (const start of STARTS) {
        const { hand, body, copy, run } = setup(start, speed);
        expect(run(TAKE_FRAMES)).toBeLessThan(15);
        expect(copy.quaternion.angleTo(new THREE.Quaternion())).toBeCloseTo(0);
        run(start % 90);
        hand.putBack();
        expect(run(TAKE_FRAMES - 1)).toBeLessThan(15);
        // 着くコマは、時間の足し算の誤差で 1 つ前後する
        run(2);
        expect(body.visible).toBe(true);
      }
    },
  );

  it('手元へ来る途中で戻しても、画像の上の物の向きへ跳ねずに戻る', () => {
    for (const start of STARTS) {
      const { hand, run, gap } = setup(start, 72);
      run(12);
      hand.putBack();
      expect(run(11)).toBeLessThan(15);
      expect(gap()).toBeLessThan(15);
    }
  });

  it('手に取っている間に画像を見失い、物の向きが変わっていても、近いほうの回り方で戻る', () => {
    for (const start of STARTS) {
      const { hand, anchor, run } = setup(start, 72);
      run(TAKE_FRAMES);
      anchor.visible = false;
      run(150);
      anchor.visible = true;
      hand.putBack();
      expect(run(TAKE_FRAMES - 1)).toBeLessThan(15);
    }
  });

  it('手元へ来る途中でなぞっても跳ねない', () => {
    for (const start of STARTS) {
      const { hand, run } = setup(start, 72);
      for (let i = 0; i < TAKE_FRAMES; i += 1) {
        hand.turn(6, 0);
        expect(run(1)).toBeLessThan(20);
      }
    }
  });
});
