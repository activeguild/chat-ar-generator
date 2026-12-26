import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { followFingers } from '../../../runtime/hand-fingers.js';
import { createPartHand, PICK_SECONDS, TOUCH_AROUND } from '../../../runtime/pick-up.js';

// three には型定義を入れていないので、文字列で読み込む
const THREE_MODULE: string = 'three';
const THREE = await import(THREE_MODULE);

type Vec = { x: number; y: number; z: number };
type Vec2 = { x: number; y: number };
const GUIDE = 'なぞると回り、2 本の指で大きくなります。\nもう一度押すと戻ります。';
const hint = () => {
  const found = document.querySelector('.hand-hint') as HTMLElement;
  return found.hidden ? null : found.textContent;
};
const esc = (init: KeyboardEventInit = {}) =>
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', ...init }));

let clock = 0;
beforeEach(() => {
  clock = 10_000;
  document.body.innerHTML = '<div class="hud-bottom"><div class="note" id="note"></div></div>';
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
});
afterEach(() => {
  document.body.className = '';
});

/** 画像の幅を 1 m として、斜め上 2 m から見る場面 */
function setup({ aspect = 0.5, fov = 60, instant = false } = {}) {
  const camera = new THREE.PerspectiveCamera(fov, aspect, 0.01, 100);
  camera.position.set(0, 1.4, 1.4);
  camera.lookAt(0, 0, 0);
  const anchor = new THREE.Group();
  anchor.rotation.x = -Math.PI / 2;
  const dock = document.querySelector('.hud-bottom') as HTMLElement;
  const hand = createPartHand(THREE, { camera, anchor, dock, instant });
  /** 部品を 1 つ置く。size は画像の幅に対する大きさ */
  const add = (geometry: unknown, spec: object, { x = 0.3, size = 0.2 } = {}) => {
    const material = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.3 });
    material.userData.baseOpacity = 1;
    material.depthWrite = false;
    const mesh = new THREE.Mesh(geometry, material);
    const [holder, body] = [new THREE.Group(), new THREE.Group()];
    holder.position.set(x, 0.1, 0);
    body.scale.setScalar(size);
    body.add(mesh);
    holder.add(body);
    anchor.add(holder);
    return { spec, settled: true, place: { holder, body, meshes: [mesh] } };
  };
  const ball = (options?: { x?: number; size?: number }) =>
    add(new THREE.SphereGeometry(0.5, 32, 16), { type: 'shape' }, options);
  const photo = (width: number, height: number) =>
    add(new THREE.PlaneGeometry(width, height), { type: 'image' });
  const run = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) hand.update(1 / 60);
    clock += seconds * 1000;
  };
  /** 手元の場面に出ている写し（無ければ undefined） */
  const copy = () => hand.scene.children.find((o: { isMesh?: boolean }) => o.isMesh);
  /** 手元の場面を描くときの映し方（大きくして見る分が入る） */
  const lens = () => {
    let seen = new THREE.Matrix4();
    const render = (_: unknown, view: { projectionMatrix: typeof seen }) => {
      seen = view.projectionMatrix.clone();
    };
    hand.render({ autoClear: true, clearDepth: () => {}, render });
    return seen;
  };
  /** 写しが画面に占める幅・高さ（0〜1）と、中心 */
  const looks = () => {
    const mesh = copy();
    const projection = lens();
    mesh.updateWorldMatrix(true, false);
    const { position } = mesh.geometry.attributes;
    const box = new THREE.Box3();
    const point = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      box.expandByPoint(point.applyMatrix4(projection));
    }
    const { x, y } = box.getSize(new THREE.Vector3());
    return { width: x / 2, height: y / 2, center: box.getCenter(new THREE.Vector3()) as Vec };
  };
  /** 画像の上での、カメラから見た場所 */
  const seenAt = ({ place }: ReturnType<typeof add>) => {
    camera.updateMatrixWorld();
    const at = place.meshes[0].getWorldPosition(new THREE.Vector3());
    return at.applyMatrix4(camera.matrixWorldInverse);
  };
  return { camera, anchor, hand, add, ball, photo, run, copy, lens, looks, seenAt };
}

describe('createPartHand（画像トラッキングで押した物を手に取る。part-pick-up.md）', () => {
  it('押した所から始まり、0.45 秒で画面の中央に来て、元の部品は隠れる（R2）', () => {
    const { hand, ball, run, copy, looks, seenAt } = setup();
    const part = ball();
    const from = seenAt(part);
    hand.take(part);
    expect(hand.isHolding()).toBe(true);
    expect(copy().position.distanceTo(from)).toBeCloseTo(0, 5);
    expect(copy().scale.x).toBeCloseTo(0.2, 5);
    expect(part.place.body.visible).toBe(false);
    run(PICK_SECONDS / 2);
    expect(copy().position.distanceTo(from)).toBeGreaterThan(0.3);
    expect(copy().position.z).toBeLessThan(-0.5);
    run(PICK_SECONDS / 2 + 0.05);
    const { center } = looks();
    expect(center.x).toBeCloseTo(0, 2);
    expect(center.y).toBeCloseTo(0, 2);
    expect(copy().position.z).toBeCloseTo(-0.3, 5);
  });

  it('形は、置いた大きさによらず、画面の短い辺の 55% に見える。画面の向きを変えたらそろえ直す（R2）', () => {
    for (const size of [0.05, 1.5]) {
      const { camera, hand, ball, run, looks } = setup({ aspect: 0.5 });
      hand.take(ball({ size }));
      run(1);
      expect(looks().width).toBeCloseTo(0.55, 2);
      camera.aspect = 2;
      camera.updateProjectionMatrix();
      run(1 / 60);
      expect(looks().height).toBeCloseTo(0.55, 2);
      document.querySelector('.hand-hint')?.remove();
    }
  });

  it.each([
    ['横長', 1, 0.5, 'width', 0.85],
    ['縦長', 1, 4, 'height', 0.6],
  ] as const)(
    '%sの写真は、幅 85%%・高さ 60%% のどちらかいっぱいに、表を向けて出る（R2）',
    (_, width, height, side, share) => {
      const { hand, photo, run, copy, looks } = setup({ aspect: 0.5 });
      hand.take(photo(width, height));
      run(1);
      const seen = looks();
      expect(seen[side]).toBeCloseTo(share, 3);
      expect(seen.width).toBeLessThanOrEqual(0.851);
      expect(seen.height).toBeLessThanOrEqual(0.601);
      expect(copy().quaternion).toMatchObject({ x: 0, y: 0, z: 0, w: 1 });
    },
  );

  it.each([
    ['広い画角', 60],
    ['スマホを横に持ったときの狭い画角', 33.4],
  ])('横長の画面（%s）の横長の写真は、左右に回しても上下が切れない大きさにする（R2）', (_, fov) => {
    const { hand, photo, run, looks } = setup({ aspect: 844 / 390, fov });
    hand.take(photo(1, 1 / 3));
    run(1);
    expect(looks().width).toBeGreaterThan(0.4);
    const heights = Array.from({ length: 18 }, () => {
      hand.turn(10, 0);
      run(1 / 60);
      return looks().height;
    });
    expect(Math.max(...heights)).toBeCloseTo(0.9, 2);
  });

  it('画面の中央を少し外れたカメラでも、画面の中央に出す', () => {
    const { camera, hand, ball, run, looks } = setup();
    camera.projectionMatrix.elements[8] = 0.2;
    camera.projectionMatrix.elements[9] = -0.1;
    hand.take(ball());
    run(1);
    expect(looks().center.x).toBeCloseTo(0, 1);
    expect(looks().center.y).toBeCloseTo(0, 1);
  });

  it('なぞった向きに回り、手に取っていないときは回らない（R3）', () => {
    const { hand, photo, run, copy } = setup();
    hand.turn(100, 0);
    hand.take(photo(1, 1));
    run(1);
    hand.turn(90, 0);
    run(1 / 60);
    const front = () => new THREE.Vector3(0, 0, 1).applyQuaternion(copy().quaternion);
    expect(front().x).toBeCloseTo(Math.SQRT1_2, 5);
    run(1);
    expect(front().x).toBeCloseTo(Math.SQRT1_2, 5);
    hand.turn(-90, 180);
    run(1 / 60);
    expect(front().y).toBeCloseTo(-1, 5);
  });

  it('戻すと 0.45 秒で、画像の上の、いまの場所へ戻って元の部品が出る（R4）', () => {
    const { hand, ball, run, copy, seenAt } = setup();
    const part = ball();
    hand.take(part);
    run(1);
    part.place.holder.position.x = -0.3;
    expect(hand.press()).toBe(true);
    expect(hand.isHolding()).toBe(false);
    run(PICK_SECONDS - 1 / 30);
    expect(copy().position.distanceTo(seenAt(part))).toBeLessThan(0.05);
    expect(part.place.body.visible).toBe(false);
    run(0.1);
    expect(copy()).toBeUndefined();
    expect(part.place.body.visible).toBe(true);
  });

  it('手に取った・戻した直後の 0.6 秒は、押しても何も起きない。その後は、ほかの動きに譲る（R4）', () => {
    const { hand, ball } = setup();
    expect(hand.press()).toBe(false);
    hand.take(ball());
    clock += 599;
    expect(hand.press()).toBe(true);
    expect(hand.isHolding()).toBe(true);
    clock += 1;
    expect(hand.press()).toBe(true);
    expect(hand.isHolding()).toBe(false);
    clock += 599;
    expect(hand.press()).toBe(true);
    clock += 1;
    expect(hand.press()).toBe(false);
  });

  it('Esc で戻る。先に使われた Esc と、押し続けた分では戻らない（R4）', () => {
    const { hand, ball } = setup();
    esc();
    expect(hint()).toBeNull();
    hand.take(ball());
    const used = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    used.preventDefault();
    window.dispatchEvent(used);
    esc({ repeat: true });
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(hand.isHolding()).toBe(true);
    esc();
    expect(hand.isHolding()).toBe(false);
  });

  it('画像を見失っても手元に残って回せ、戻すとすぐ消える（R3・R4）', () => {
    const { anchor, hand, ball, run, copy } = setup();
    const part = ball();
    hand.take(part);
    run(0.1);
    anchor.visible = false;
    part.settled = false;
    run(1);
    expect(copy().position.z).toBeCloseTo(-0.3, 5);
    hand.turn(90, 0);
    run(1 / 60);
    expect(copy().quaternion.y).toBeGreaterThan(0.3);
    hand.putBack();
    run(1 / 60);
    expect(copy()).toBeUndefined();
    expect(part.place.body.visible).toBe(true);
  });

  it('見つけ直して、元の部品が登場し直している途中に戻すと、すぐ消える（R4）', () => {
    const { hand, ball, run, copy } = setup();
    const part = ball();
    hand.take(part);
    run(1);
    part.settled = false;
    part.place.holder.scale.setScalar(0);
    hand.putBack();
    run(1 / 60);
    expect(copy()).toBeUndefined();
  });

  it('戻っている途中に別の物を手に取ると、前の物はすぐ元に戻る', () => {
    const { hand, ball, photo, run, copy } = setup();
    const [a, b] = [ball(), photo(1, 1)];
    hand.take(a);
    run(1);
    hand.putBack();
    run(0.1);
    hand.take(b);
    expect(a.place.body.visible).toBe(true);
    expect(b.place.body.visible).toBe(false);
    expect(copy().geometry).toBe(b.place.meshes[0].geometry);
  });

  it('手に取っている間だけ案内を出し、画面にもしるしを付ける（R3・R5）', () => {
    const { hand, ball } = setup();
    expect(hint()).toBeNull();
    hand.take(ball());
    expect(hint()).toBe(GUIDE);
    expect(document.body.classList.contains('hand-held')).toBe(true);
    hand.putBack();
    expect(hint()).toBeNull();
    expect(document.body.classList.contains('hand-held')).toBe(false);
  });

  it('視差効果を減らす端末では、途中を見せずに切り替える（R8）', () => {
    const { hand, ball, copy } = setup({ instant: true });
    hand.take(ball());
    hand.update(1 / 60);
    expect(copy().position.z).toBeCloseTo(-0.3, 5);
    hand.putBack();
    hand.update(1 / 60);
    expect(copy()).toBeUndefined();
  });

  it('手に取れるのは、登場し終えて中身のある、説明の無い 3D の形と画像だけ（R2・R6）', () => {
    const { hand, ball } = setup();
    const part = ball();
    const can = (spec: object, rest: object = {}) => hand.canTake({ ...part, spec, ...rest });
    expect(can({ type: 'shape' })).toBe(true);
    expect(can({ type: 'image' })).toBe(true);
    expect(can({ type: 'image', info: { heading: 'りんご', text: '' } })).toBe(false);
    for (const type of ['text', 'card', 'link', 'slides', 'video', 'character']) {
      expect(can({ type })).toBe(false);
    }
    expect(can({ type: 'shape' }, { settled: false })).toBe(false);
    expect(can({ type: 'image' }, { place: { ...part.place, meshes: [] } })).toBe(false);
  });

  it('写しは、登場の途中の透明度・奥行きの書き方を引き継がず、元の材質を変えない', () => {
    const { hand, ball, copy } = setup();
    const part = ball();
    const [mesh] = part.place.meshes;
    const trim = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    const depthOnly = new THREE.Mesh(
      mesh.geometry,
      new THREE.MeshBasicMaterial({ colorWrite: false }),
    );
    mesh.add(trim, depthOnly);
    mesh.renderOrder = 3;
    hand.take(part);
    expect(copy()).toMatchObject({ renderOrder: 0 });
    expect(copy().material).toMatchObject({ opacity: 1, depthWrite: true });
    expect(mesh.material).toMatchObject({ opacity: 0.3, depthWrite: false });
    expect(copy().children).toHaveLength(1);
    expect(copy().children[0].geometry).toBe(trim.geometry);
  });

  it('描いた場面の上に重ね、手に取っていないときは描かない', () => {
    const { camera, hand, ball, run } = setup();
    const calls: string[] = [];
    const renderer = {
      autoClear: true,
      clearDepth: () => calls.push('clearDepth'),
      render: (scene: unknown, view: { projectionMatrix: { elements: number[] } }) => {
        expect(scene).toBe(hand.scene);
        expect(view.projectionMatrix.elements).toEqual(camera.projectionMatrix.elements);
        calls.push(`render ${renderer.autoClear}`);
      },
    };
    hand.render(renderer);
    hand.update(1);
    expect(calls).toEqual([]);
    hand.take(ball());
    run(0.1);
    hand.render(renderer);
    expect(calls).toEqual(['clearDepth', 'render false']);
    expect(renderer.autoClear).toBe(true);
  });
});

describe('手に取った物を大きくする（part-pick-up-zoom.md）', () => {
  const CENTER = { x: 0, y: 0 };
  /** 写真（幅いっぱいに出る）を手に取って、出そろった所 */
  const holding = () => {
    const scene = setup({ aspect: 0.5 });
    const part = scene.photo(1, 1);
    scene.hand.take(part);
    scene.run(1);
    return { ...scene, part };
  };

  it('大きさは 1〜4 倍で、前の大きさに掛ける（R1）', () => {
    const { hand, looks } = holding();
    expect(looks().width).toBeCloseTo(0.85, 3);
    hand.zoom(2, CENTER);
    expect(looks().width).toBeCloseTo(1.7, 3);
    hand.zoom(1.5, CENTER);
    expect(looks().width).toBeCloseTo(2.55, 3);
    hand.zoom(10, CENTER);
    expect(looks().width).toBeCloseTo(3.4, 3);
    hand.zoom(0.01, CENTER);
    expect(looks().width).toBeCloseTo(0.85, 3);
  });

  it('指の間にあった所が、指の間に残る。上限を超えて広げてもずれない（R2）', () => {
    const { hand, lens } = holding();
    const at = { x: 0.6, y: 0.3 };
    // 画面の at に見えている、手元の距離の点
    const spot = new THREE.Vector3(at.x, at.y, 0).applyMatrix4(lens().invert());
    spot.multiplyScalar(-0.3 / spot.z);
    const seen = () => spot.clone().applyMatrix4(lens());
    for (const scale of [2, 1.7, 5]) {
      hand.zoom(scale, at);
      expect(seen().x).toBeCloseTo(at.x, 5);
      expect(seen().y).toBeCloseTo(at.y, 5);
    }
    hand.zoom(1, at, { x: 0.4, y: 0.35 });
    expect(seen().x).toBeCloseTo(0.4, 5);
    expect(seen().y).toBeCloseTo(0.35, 5);
  });

  it.each([
    ['横長', 3, 1],
    ['正方形', 1, 1],
    ['縦長', 1, 4],
  ])(
    '%sの写真を 4 倍で端まで動かしても、ふちが画面の中央より外へ行かない（R2）',
    (_, width, height) => {
      for (const aspect of [0.5, 16 / 9]) {
        const { hand, photo, run, looks } = setup({ aspect });
        hand.take(photo(width, height));
        run(1);
        hand.zoom(4, CENTER);
        for (const [x, y] of [
          [10, 10],
          [-10, -10],
        ] as const) {
          hand.zoom(1, CENTER, { x, y });
          const { center, ...size } = looks();
          expect(Math.abs(center.x)).toBeCloseTo(Math.min(3, size.width), 5);
          expect(Math.abs(center.y)).toBeCloseTo(Math.min(3, size.height), 5);
        }
        document.querySelector('.hand-hint')?.remove();
      }
    },
  );

  it.each([
    ['斜めに傾けた写真', new THREE.PlaneGeometry(3, 1), 90],
    ['斜めに傾けた正方形の写真', new THREE.PlaneGeometry(1, 1), 60],
    ['円すい', new THREE.ConeGeometry(0.5, 1, 32), 0],
  ])('%sを 4 倍で 4 つの角へ動かしても、画面に見えている（R2）', (_, geometry, px) => {
    const { hand, add, run, copy, lens } = setup({ aspect: 0.5 });
    hand.take(add(geometry, { type: 'shape' }));
    run(1);
    hand.turn(px, 0);
    hand.turn(0, px);
    hand.zoom(4, CENTER);
    const triangle = [0, 1, 2].map(() => new THREE.Vector2());
    for (const [x, y] of [
      [9, 9],
      [-9, 9],
      [9, -9],
      [-9, -9],
    ] as const) {
      hand.zoom(1, CENTER, { x, y });
      run(1 / 60);
      copy().updateWorldMatrix(true, false);
      const { position } = geometry.attributes;
      const at = (i: number) => {
        const { x, y } = new THREE.Vector3()
          .fromBufferAttribute(position, geometry.index.getX(i))
          .applyMatrix4(copy().matrixWorld)
          .applyMatrix4(lens());
        return { x, y };
      };
      // 画面の点のうち、どれかの面に載っているものの数
      let covered = 0;
      for (let i = 0; i < geometry.index.count; i += 3) {
        triangle.forEach((corner, k) => corner.copy(at(i + k)));
        const [a, b, c] = triangle;
        const side = (p: Vec2, q: Vec2, r: Vec2) =>
          (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
        for (let u = -0.95; u < 1; u += 0.1) {
          for (let v = -0.95; v < 1; v += 0.1) {
            const spot = { x: u, y: v };
            const sides = [side(a, b, spot), side(b, c, spot), side(c, a, spot)];
            if (sides.every((s) => s > 0) || sides.every((s) => s < 0)) covered++;
          }
        }
      }
      // 400 点のうち 1 割
      expect(covered).toBeGreaterThan(40);
    }
  });

  it('端まで動かした写真を真横まで回しても、画面に残る（R2）', () => {
    const { hand, looks, run } = holding();
    hand.zoom(4, CENTER, { x: 3, y: 0 });
    expect(looks().center.x).toBeCloseTo(3, 5);
    for (let i = 0; i < 72; i++) {
      hand.turn(10, 0);
      run(1 / 60);
      const { center, width } = looks();
      expect(Math.abs(center.x)).toBeLessThanOrEqual(width + 1e-6);
    }
    expect(Math.abs(looks().center.x)).toBeLessThan(0.2);
  });

  it('大きくしたまま画面の向きを変えても、画面に残る（R2）', () => {
    const { camera, hand, ball, run, looks } = setup({ aspect: 0.5 });
    hand.take(ball());
    run(1);
    hand.zoom(4, CENTER, { x: 3, y: 0 });
    camera.aspect = 16 / 9;
    camera.updateProjectionMatrix();
    run(1 / 60);
    const { center, width } = looks();
    expect(center.x).toBeCloseTo(width, 2);
  });

  it('2 本の指で触れたまま Esc で戻し終えても、指の動きで止まらない（R5）', () => {
    const { hand, run, copy } = holding();
    hand.putBack();
    run(1);
    expect(copy()).toBeUndefined();
    expect(hand.lens()).toBeUndefined();
    expect(() => hand.zoom(2, CENTER, CENTER, hand.lens())).not.toThrow();
  });

  it('大きくしたまま画像を見失っても残り、戻すとすぐ消える（R6）', () => {
    const { anchor, hand, looks, run, copy } = holding();
    hand.zoom(4, CENTER);
    anchor.visible = false;
    run(1);
    expect(looks().width).toBeCloseTo(3.4, 3);
    hand.putBack();
    run(1 / 60);
    expect(copy()).toBeUndefined();
  });

  it.each([
    ['上限', 4],
    ['中ほど', 2],
    ['下限', 1],
  ])('2 本の指を、間を変えずに一緒に動かしても、大きさは変わらない（%s。R2）', (_, scale) => {
    const { hand, looks } = holding();
    hand.zoom(scale, CENTER);
    const { width } = looks();
    const canvas = document.createElement('canvas');
    canvas.setPointerCapture = () => {};
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 800 }) as DOMRect;
    followFingers(canvas, hand, { dragPx: 10, onDrag: () => {} });
    const send = (type: string, pointerId: number, clientX: number) =>
      canvas.dispatchEvent(new PointerEvent(type, { pointerId, clientX, clientY: 400 }));
    send('pointerdown', 1, 140);
    send('pointerdown', 2, 260);
    // 動きは指ごとに 1 つずつ届くので、途中では間が変わって見える
    for (const to of [40, 80, 20, 0]) {
      send('pointermove', 1, 140 + to);
      send('pointermove', 2, 260 + to);
      expect(looks().width).toBeCloseTo(width, 5);
      send('pointermove', 2, 260 - to);
      send('pointermove', 1, 140 - to);
      expect(looks().width).toBeCloseTo(width, 5);
    }
  });

  it('動かせるのは、1 倍のときの画面の端が画面の端に来るまで。1 倍に戻すと中央に戻る（R2）', () => {
    const { hand, looks } = holding();
    hand.zoom(3, CENTER);
    hand.zoom(1, CENTER, { x: -10, y: 10 });
    expect(looks().center.x).toBeCloseTo(-2, 5);
    // 高さは画面の 42.5% なので、下のふちが中央に来た所で止まる
    expect(looks().center.y).toBeCloseTo(1.275, 5);
    hand.zoom(0.5, CENTER);
    expect(Math.abs(looks().center.x)).toBeLessThanOrEqual(0.5001);
    hand.zoom(0.1, { x: 0.9, y: -0.9 });
    expect(looks().center.x).toBeCloseTo(0, 5);
    expect(looks().center.y).toBeCloseTo(0, 5);
  });

  it('大きくした分だけ、なぞって回る角度を小さくし、大きさは残る（R4）', () => {
    const { hand, looks, run, copy } = holding();
    hand.zoom(4, CENTER);
    hand.turn(90, 0);
    run(1 / 60);
    const front = new THREE.Vector3(0, 0, 1).applyQuaternion(copy().quaternion);
    expect(front.x).toBeCloseTo(Math.sin(Math.PI / 16), 5);
    expect(looks().height).toBeGreaterThan(1.6);
  });

  it('戻す間に大きさも戻り、着いたときは画像の上の部品とずれない。次は 1 倍から始まる（R6）', () => {
    const { hand, looks, run, lens, camera, part } = holding();
    hand.zoom(4, CENTER, { x: 1, y: 1 });
    hand.putBack();
    let last = looks().width;
    for (let i = 0; i < 26; i++) {
      run(1 / 60);
      expect(looks().width).toBeLessThanOrEqual(last + 1e-6);
      last = looks().width;
    }
    const [now, plain] = [lens().elements, camera.projectionMatrix.elements];
    for (const i of [0, 5, 8, 9]) expect(now[i]).toBeCloseTo(plain[i], 1);
    run(0.2);
    clock += 1000;
    hand.take(part);
    run(1);
    expect(looks().width).toBeCloseTo(0.85, 3);
  });

  it('手に取っていない・戻っている途中は、大きさを変えない（R6）', () => {
    const { hand, looks, run } = holding();
    hand.putBack();
    hand.zoom(3, CENTER);
    expect(looks().width).toBeCloseTo(0.85, 3);
    run(1);
    expect(() => hand.zoom(3, CENTER)).not.toThrow();
  });
});

describe('まわりを探す点', () => {
  it('小さく見える物でも、ふちの近くのどこを押しても当たり、離れた所では当たらない（R2）', () => {
    /** 直径 size px の丸い物の、ふちから gap px 外を、すべての向きから押したときに当たる割合 */
    const rate = (size: number, gap: number) => {
      const hit = Array.from({ length: 360 }, (_, degree) => {
        const angle = (degree / 180) * Math.PI;
        const center = [Math.cos(angle), Math.sin(angle)].map((n) => n * (size / 2 + gap));
        return TOUCH_AROUND.some(
          ([x, y]: number[]) =>
            Math.hypot(
              (x as number) - (center[0] as number),
              (y as number) - (center[1] as number),
            ) <=
            size / 2,
        );
      });
      return hit.filter(Boolean).length / hit.length;
    };
    for (const size of [12, 16, 30, 100]) {
      for (let gap = 1; gap <= 14; gap++)
        expect([size, gap, rate(size, gap)]).toEqual([size, gap, 1]);
      expect(rate(size, 17)).toBe(0);
    }
  });
});
