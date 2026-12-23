import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createHand, handGuide, PICK_SECONDS } from '../../../runtime/pick-up.js';

// three には型定義を入れていないので、文字列で読み込む
const THREE_MODULE: string = 'three';
const THREE = await import(THREE_MODULE);

type Options = { at?: [number, number, number]; size?: number; turn?: number; label?: boolean };
type Vec = { x: number; y: number; z: number };

/** 半径 0.5 m の球を 1 つ置いた、ar360.js の items と同じ形の物 */
function makeItem({ at = [0, 0, -5], size = 1, turn = 0, label = true }: Options = {}) {
  const holder = new THREE.Group();
  holder.position.set(...at);
  holder.rotation.y = 0.7;
  const body = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.5, 32, 16));
  body.add(mesh);
  holder.add(body);
  const world = new THREE.Group();
  world.rotation.y = 0.4;
  world.add(holder);
  const item = {
    holder,
    body,
    mesh,
    label: label ? { visible: true } : null,
    halo: label ? { visible: true } : null,
    turn: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn),
    spin: 10,
    bounce: 1,
    grab: null as unknown,
  };
  /** ar360.js の描画ループが毎フレーム入れ直す、いつもの姿 */
  const rest = () => {
    body.scale.setScalar(size);
    body.quaternion.copy(item.turn);
  };
  rest();
  return { item, rest };
}

function setup(options: { aspect?: number; instant?: boolean } = {}) {
  const camera = new THREE.PerspectiveCamera(60, options.aspect ?? 0.5, 0.1, 100);
  const hand = createHand(THREE, { camera, fov: 60, instant: options.instant ?? false });
  /** seconds 秒ぶん、60 fps で進める */
  const run = (seconds: number, ...rests: (() => void)[]) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      for (const rest of rests) rest();
      hand.update(1 / 60);
    }
  };
  return { camera, hand, run };
}

const worldOf = (mesh: { getWorldPosition: (v: unknown) => Vec }): Vec =>
  mesh.getWorldPosition(new THREE.Vector3());
/** 見ている人（camera）から見た、物の向き */
const seen = (camera: { quaternion: unknown }, mesh: unknown) =>
  new THREE.Quaternion()
    .copy(camera.quaternion)
    .invert()
    .multiply(
      (mesh as { getWorldQuaternion: (q: unknown) => unknown }).getWorldQuaternion(
        new THREE.Quaternion(),
      ),
    );
/** 物の表（+Z）が、見ている人から見て向いている方 */
const front = (camera: { quaternion: unknown }, mesh: unknown): Vec =>
  new THREE.Vector3(0, 0, 1).applyQuaternion(seen(camera, mesh));

describe('createHand（押した物を手に取る。ar360-pick-up.md の R2〜R5・R7）', () => {
  it('手に取ると 0.45 秒で、見ている向きの正面 0.3 m に来る', () => {
    const { camera, hand, run } = setup();
    camera.position.set(1, 0.2, 2);
    camera.rotation.set(0.3, 1.2, 0, 'YXZ');
    const { item, rest } = makeItem();
    hand.take(item);
    expect(hand.item).toBe(item);
    run(PICK_SECONDS / 2, rest);
    const half = worldOf(item.mesh);
    expect(camera.position.distanceTo(half)).toBeGreaterThan(0.7);
    run(PICK_SECONDS / 2 + 0.05, rest);
    const local = camera.position
      .clone()
      .add(new THREE.Vector3(0, 0, -0.3).applyQuaternion(camera.quaternion));
    expect(local.distanceTo(worldOf(item.mesh))).toBeCloseTo(0, 5);
    // 見回し・歩きに付いてくる
    camera.position.set(0, 0, 0);
    camera.rotation.set(0, 0, 0);
    run(1 / 60, rest);
    expect(worldOf(item.mesh).z).toBeCloseTo(-0.3, 5);
  });

  /** 画面の短い辺に対する、カメラから見た物の幅と高さの長いほう */
  const looks = (
    camera: { aspect: number; updateMatrixWorld: () => void },
    mesh: { geometry: { attributes: { position: { count: number } } }; matrixWorld: unknown },
  ) => {
    camera.updateMatrixWorld();
    const { position } = mesh.geometry.attributes;
    const box = new THREE.Box3();
    const point = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).project(camera);
      box.expandByPoint(point);
    }
    const { x, y } = box.getSize(new THREE.Vector3());
    return Math.max(x * camera.aspect, y) / 2 / Math.min(1, camera.aspect);
  };

  it('元の大きさ・距離によらず、画面の短い辺の 55% の大きさに見える。画面の向きを変えてもそろえ直す', () => {
    for (const options of [
      { size: 0.3 },
      { size: 3 },
      { at: [0, 1, -20] as [number, number, number] },
    ]) {
      const { camera, hand, run } = setup({ aspect: 0.5 });
      const { item, rest } = makeItem(options);
      hand.take(item);
      run(1, rest);
      item.mesh.updateWorldMatrix(true, false);
      expect(looks(camera, item.mesh)).toBeCloseTo(0.55, 2);
      camera.aspect = 2;
      camera.updateProjectionMatrix();
      run(1 / 60, rest);
      item.mesh.updateWorldMatrix(true, false);
      expect(looks(camera, item.mesh)).toBeCloseTo(0.55, 2);
    }
  });

  it('角のある形・細長い形・傾けた形も、手前に出た分を含めて 55% に見える', () => {
    for (const [geometry, turn] of [
      [new THREE.BoxGeometry(0.8, 0.8, 0.8), 0],
      [new THREE.BoxGeometry(0.8, 0.8, 0.8), Math.PI / 4],
      [new THREE.TetrahedronGeometry(0.7), 0],
      [new THREE.ConeGeometry(0.2, 0.8), 0],
      [new THREE.BoxGeometry(0.8, 0.1, 0.1), 0],
    ]) {
      const { camera, hand, run } = setup({ aspect: 2 });
      const { item, rest } = makeItem({ turn });
      item.mesh.geometry = geometry;
      hand.take(item);
      run(1, rest);
      item.mesh.updateWorldMatrix(true, false);
      // 前後で左右の幅が違う形は、広いほうの端で決まるので少し小さい
      expect(looks(camera, item.mesh)).toBeGreaterThan(0.5);
      expect(looks(camera, item.mesh)).toBeLessThan(0.555);
    }
  });

  it('奥へ向けた細長い物は、なぞって横を向けても画面に収まる大きさにする', () => {
    const { camera, hand, run } = setup({ aspect: 1 });
    const { item, rest } = makeItem({ turn: Math.PI / 2 });
    item.mesh.geometry = new THREE.BoxGeometry(0.8, 0.05, 0.05);
    hand.take(item);
    run(1, rest);
    hand.turn(180, 0);
    run(1 / 60, rest);
    item.mesh.updateWorldMatrix(true, false);
    expect(looks(camera, item.mesh)).toBeGreaterThan(0.5);
    expect(looks(camera, item.mesh)).toBeLessThan(0.65);
  });

  it('飾りのはみ出しも含めた大きさでそろえ、その中心を画面の中央に置く', () => {
    const { camera, hand, run } = setup({ aspect: 1 });
    const { item, rest } = makeItem();
    const trim = new THREE.Mesh(new THREE.SphereGeometry(0.5, 32, 16));
    trim.position.y = 1;
    item.mesh.add(trim);
    hand.take(item);
    run(1, rest);
    trim.updateWorldMatrix(true, false);
    const [a, b] = [worldOf(item.mesh), worldOf(trim)];
    expect((a.x + b.x) / 2).toBeCloseTo(0, 5);
    expect((a.y + b.y) / 2).toBeCloseTo(0, 5);
    expect((a.z + b.z) / 2).toBeCloseTo(-0.3, 5);
    // 上下に 2 つ並ぶので、1 つは半分くらいの高さに見える
    expect(looks(camera, trim)).toBeGreaterThan(0.24);
    expect(looks(camera, trim)).toBeLessThan(0.31);
  });

  it('自転の途中でも、設定の向きの正面から始まる', () => {
    const { camera, hand, run } = setup();
    camera.rotation.set(0.2, 2, 0, 'YXZ');
    const { item, rest } = makeItem({ turn: Math.PI / 2 });
    item.mesh.rotation.set(1, 30, 0);
    hand.take(item);
    expect(item).toMatchObject({ spin: 0, bounce: 0 });
    run(1, rest);
    expect(front(camera, item.mesh).x).toBeCloseTo(1, 5);
  });

  it('なぞった向きに回り、離した後は回り続けない', () => {
    const { camera, hand, run } = setup();
    const { item, rest } = makeItem();
    hand.take(item);
    run(1, rest);
    hand.turn(90, 0);
    run(1 / 60, rest);
    const right = front(camera, item.mesh);
    expect(right.x).toBeCloseTo(Math.SQRT1_2, 5);
    expect(right.z).toBeCloseTo(Math.SQRT1_2, 5);
    run(1, rest);
    expect(front(camera, item.mesh).x).toBeCloseTo(Math.SQRT1_2, 5);
    // 横を向いた後でも、下へなぞれば、見ている人から見て下へ回る
    hand.turn(-90, 0);
    hand.turn(0, 180);
    run(1 / 60, rest);
    expect(front(camera, item.mesh).y).toBeCloseTo(-1, 5);
  });

  it('戻すと 0.45 秒で元の姿に戻り、ラベルと光の輪が出る', () => {
    const { hand, run } = setup();
    const { item, rest } = makeItem({ size: 2 });
    item.mesh.rotation.set(0.5, 1 + Math.PI * 4, 0);
    hand.take(item);
    expect(item.label?.visible).toBe(false);
    expect(item.halo?.visible).toBe(false);
    run(1, rest);
    hand.turn(50, 20);
    hand.putBack();
    expect(hand.item).toBeNull();
    run(PICK_SECONDS / 2, rest);
    expect(item.grab).not.toBeNull();
    expect(item.label?.visible).toBe(false);
    run(PICK_SECONDS / 2 + 0.05, rest);
    expect(item.grab).toBeNull();
    expect(item.body.position).toMatchObject({ x: 0, y: 0, z: 0 });
    expect(item.body.scale.x).toBe(2);
    expect(item.mesh.rotation.x).toBeCloseTo(0.5, 5);
    // 自転の続きから動くよう、同じ向きに戻る（何周もした分は巻き戻さない）
    expect(item.mesh.rotation.y).toBeCloseTo(1, 5);
    expect(item.label?.visible).toBe(true);
    expect(item.halo?.visible).toBe(true);
    // 済んだ後は触らない
    item.body.position.x = 3;
    run(0.1, rest);
    expect(item.body.position.x).toBe(3);
  });

  it('戻る途中の物をまた手に取ると、その場から手元へ来る。ほかの物も手に取れる', () => {
    const { hand, run } = setup();
    const a = makeItem();
    const b = makeItem({ at: [3, 0, 0], label: false });
    hand.take(a.item);
    run(1, a.rest, b.rest);
    hand.turn(90, 0);
    hand.putBack();
    run(0.1, a.rest, b.rest);
    const before = worldOf(a.item.mesh);
    hand.take(a.item);
    run(1 / 60, a.rest, b.rest);
    expect(new THREE.Vector3().copy(before).distanceTo(worldOf(a.item.mesh))).toBeLessThan(0.6);
    run(1, a.rest, b.rest);
    expect(worldOf(a.item.mesh).z).toBeCloseTo(-0.3, 5);
    hand.putBack();
    hand.take(b.item);
    run(1, a.rest, b.rest);
    expect(a.item.grab).toBeNull();
    expect(worldOf(b.item.mesh).z).toBeCloseTo(-0.3, 5);
    hand.putBack();
    run(1, a.rest, b.rest);
    expect(b.item.grab).toBeNull();
  });

  it('視差効果を減らす設定では、すぐ切り替わる', () => {
    const { hand, run } = setup({ instant: true });
    const { item, rest } = makeItem();
    hand.take(item);
    run(1 / 60, rest);
    expect(worldOf(item.mesh).z).toBeCloseTo(-0.3, 5);
    hand.putBack();
    run(1 / 60, rest);
    expect(item.grab).toBeNull();
  });

  it('何も手に取っていなければ、なぞる・戻すは何もしない', () => {
    const { hand } = setup();
    hand.turn(10, 10);
    hand.putBack();
    expect(hand.item).toBeNull();
  });
});

describe('handGuide（手に取っている間の案内。R5）', () => {
  it('名前と、回し方・戻し方を伝える。ラベルが無ければ名前を省く', () => {
    expect(handGuide('月のランプ')).toBe(
      '「月のランプ」なぞると回せます。もう一度押すと戻ります。',
    );
    expect(handGuide('')).toBe('なぞると回せます。もう一度押すと戻ります。');
  });
});

describe('ar360.js の Esc（R4）', () => {
  it('撮影のタイマー・プレビューの Esc より後に受け、処理済みの Esc では戻さない', () => {
    const source = readFileSync('runtime/ar360.js', 'utf8');
    const own = source.indexOf('e.defaultPrevented || photoOpen() || !hand.item');
    expect(source.indexOf('bindPhotoTimer({')).toBeGreaterThan(0);
    expect(own).toBeGreaterThan(source.indexOf('bindPhotoTimer({'));
    expect(own).toBeGreaterThan(source.indexOf('if (!photoRow.inert && !e.repeat) closePhoto()'));
  });
});
