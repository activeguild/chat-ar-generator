import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPartHand, PICK_SECONDS, TOUCH_AROUND } from '../../../runtime/pick-up.js';

// three には型定義を入れていないので、文字列で読み込む
const THREE_MODULE: string = 'three';
const THREE = await import(THREE_MODULE);

type Vec = { x: number; y: number; z: number };
const GUIDE = 'なぞると回せます。もう一度押すと戻ります。';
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
  /** 写しが画面に占める幅・高さ（0〜1）と、中心 */
  const looks = () => {
    const mesh = copy();
    mesh.updateWorldMatrix(true, false);
    const { position } = mesh.geometry.attributes;
    const box = new THREE.Box3();
    const point = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      box.expandByPoint(point.applyMatrix4(camera.projectionMatrix));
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
  return { camera, anchor, hand, add, ball, photo, run, copy, looks, seenAt };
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
