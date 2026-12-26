import { describe, expect, it } from 'vitest';
import { createPartShadow } from '../../../runtime/part-shadow.js';
import { itConfig } from '../../../test/imageTrackingConfig';
import { SYSTEM_PROMPT } from '../chat/prompt';
import { renderImageTrackingPage } from './page';

// three には型定義を入れていないので、文字列で読み込む
const THREE_MODULE: string = 'three';
const THREE = await import(THREE_MODULE);

type Spec = { type: string; tilt: number; z: number };
type Twin = { visible: boolean; matrixWorld: unknown; material: Record<string, unknown> };

const STANDING: Spec = { type: 'shape', tilt: 90, z: 0 };

function setup() {
  const anchor = new THREE.Group();
  // 画像の置き場所・向き・縮尺が、影の絵に混ざらないこと
  anchor.position.set(3, -2, -7);
  anchor.rotation.set(-1, 0.4, 0.2);
  anchor.scale.setScalar(5);
  const shadow = createPartShadow(THREE, anchor);
  const add = (
    spec: Spec,
    {
      x = 0,
      y = 0,
      z = 0,
      size = 1,
      height = 1,
      material = new THREE.MeshStandardMaterial() as unknown,
    } = {},
  ) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, height), material);
    const holder = new THREE.Group();
    holder.position.set(x, y, z);
    const body = new THREE.Group();
    body.scale.setScalar(size);
    body.add(mesh);
    holder.add(body);
    anchor.add(holder);
    const tilt = { rotation: { x: (spec.tilt * Math.PI) / 180 } };
    shadow.add(spec, { holder, tilt, body, height, meshes: [mesh] });
    return { mesh, holder, tilt, body };
  };
  const draws: { scene: { children: unknown[] }; camera: unknown; target: unknown }[] = [];
  let target: unknown = null;
  const renderer = {
    setRenderTarget: (next: unknown) => {
      target = next;
    },
    render: (scene: { children: unknown[] }, camera: unknown) =>
      draws.push({ scene, camera, target }),
  };
  const draw = () => {
    draws.length = 0;
    shadow.update(renderer);
    return draws;
  };
  /** 影の絵の中の、写した形と場所。見えないものは除く */
  const seen = () => {
    const first = draw()[0] as {
      scene: { children: Twin[] };
      camera: { projectionMatrix: unknown };
    };
    return first.scene.children.filter((o) => o.visible);
  };
  /** 画像の面の上での、部品の点 (x, y, z) の影の場所 */
  const landing = (x: number, y: number, z: number) => {
    const { camera } = draw()[0] as { camera: { projectionMatrix: unknown } };
    const at = new THREE.Vector3(x, y, z).applyMatrix4(camera.projectionMatrix);
    const half = shadow.object.scale.x / 2;
    return { x: at.x * half, y: at.y * half, depth: at.z };
  };
  return { anchor, shadow, add, draw, seen, landing, target: () => target };
}

describe('影の落ちる場所（part-shadow.md の R2）', () => {
  it('画像の面の点は真下、高さ 1 の点は左へ 0.35・下へ 0.25 ずれる', () => {
    const { add, landing } = setup();
    add(STANDING);
    const ground = landing(0.2, -0.1, 0);
    expect(ground.x).toBeCloseTo(0.2, 6);
    expect(ground.y).toBeCloseTo(-0.1, 6);
    const high = landing(0.2, -0.1, 1);
    expect(high.x).toBeCloseTo(0.2 - 0.35, 6);
    expect(high.y).toBeCloseTo(-0.1 - 0.25, 6);
  });

  it('画像の裏に沈んだ所は写さない', () => {
    const { add, landing } = setup();
    add(STANDING);
    expect(landing(0, 0, 0).depth).toBeLessThanOrEqual(1);
    expect(landing(0, 0, 1.5).depth).toBeGreaterThan(-1);
    expect(landing(0, 0, -0.01).depth).toBeGreaterThan(1);
  });

  it('画像の置き場所・向き・縮尺によらず、画像に対する姿で写す', () => {
    const { add, seen } = setup();
    add(STANDING, { x: 0.3, y: -0.2, z: 0.4, size: 0.5 });
    const [twin] = seen();
    const at = new THREE.Vector3(0, 0, 0).applyMatrix4(twin?.matrixWorld);
    expect(at.x).toBeCloseTo(0.3, 5);
    expect(at.y).toBeCloseTo(-0.2, 5);
    expect(at.z).toBeCloseTo(0.4, 5);
    const corner = new THREE.Vector3(0.5, 0, 0).applyMatrix4(twin?.matrixWorld);
    expect(corner.x).toBeCloseTo(0.55, 5);
  });

  it('端に置いた大きな部品・高く浮かせた部品の影も、敷く面に収まる', () => {
    const { add, shadow, landing } = setup();
    add(STANDING, { x: 1.5, y: -1.5, z: 1, size: 2, height: 1.5 });
    const { x, y } = landing(1.5 - 1, -1.5, 1 + 3);
    const low = landing(1.5 + 1, -1.5 - 1.5, 1);
    const half = shadow.object.scale.x / 2;
    for (const n of [x, y, low.x, low.y]) expect(Math.abs(n)).toBeLessThan(half);
  });
});

describe('敷く面の大きさと、ぼかし（R1・R2）', () => {
  it.each([
    [0.05, -1.3],
    [0.1, 0],
    [0.4, 1.5],
  ])('大きさ %f・x %f の部品が 0.8 上から落ちてくる間も、影が敷く面に収まる', (size, x) => {
    const { add, shadow, landing } = setup();
    add(STANDING, { x, y: x, z: 0, size });
    // 部品の上の端（落ちてくる高さ＋部品の高さ）の、左の端
    const high = landing(x - size / 2, x, 0.8 + size);
    const half = shadow.object.scale.x / 2;
    // 外側へ、ぼかしの分（0.044）も入る
    expect(Math.abs(high.x) + 0.044).toBeLessThan(half);
    expect(Math.abs(high.y) + 0.044).toBeLessThan(half);
  });

  it('影を落とさない、寝かせた大きな部品では、敷く面を広げない', () => {
    const { add, draw, shadow } = setup();
    add(STANDING, { size: 0.3 });
    draw();
    const alone = shadow.object.scale.x;
    add({ type: 'image', tilt: 0, z: 0 }, { x: 1.5, y: 1.5, size: 2, height: 1.4 });
    draw();
    expect(shadow.object.scale.x).toBe(alone);
  });

  it('範囲が広くて影の絵が粗いときも、1 画素より細かくぼかさない', () => {
    const stride = (options: object) => {
      const { add, draw } = setup();
      add(STANDING, options);
      const pass = draw()[1] as {
        target: { width: number };
        scene: { children: { material: { uniforms: { stride: { value: { y: number } } } } }[] };
      };
      // 3 回目（縦）の値が残っている
      const y = pass.scene.children[0]?.material.uniforms.stride.value.y ?? 0;
      return y * pass.target.width;
    };
    expect(stride({ x: 1.5, y: 1.5, z: 1, size: 2 })).toBeCloseTo(1, 6);
    expect(stride({ size: 0.3 })).toBeGreaterThan(1);
  });
});

describe('影を落とす部品（R1・R4・R5・R8）', () => {
  it.each([
    [{ type: 'shape', tilt: 0, z: 0 }, true],
    [{ type: 'image', tilt: 90, z: 0 }, true],
    [{ type: 'image', tilt: 10, z: 0 }, true],
    [{ type: 'image', tilt: 0, z: 0 }, false],
    [{ type: 'text', tilt: 0, z: 0.02 }, false],
    [{ type: 'text', tilt: 0, z: 0.03 }, true],
    [{ type: 'card', tilt: 45, z: 0 }, true],
    [{ type: 'character', tilt: 90, z: 0 }, true],
    [{ type: 'slides', tilt: 90, z: 0 }, true],
    [{ type: 'video', tilt: 90, z: 0 }, true],
    [{ type: 'link', tilt: 0, z: 0 }, false],
  ])('%j なら %s', (spec, casts) => {
    const { add, draw, shadow } = setup();
    add(spec);
    expect(draw().length > 0).toBe(casts);
    expect(shadow.object.visible).toBe(casts);
  });

  it('編集画面で動かしている間も、いまの角度と高さで決める', () => {
    const { add, draw } = setup();
    const spec = { type: 'image', tilt: 0, z: 0 };
    const { tilt } = add(spec);
    expect(draw()).toHaveLength(0);
    spec.z = 0.5;
    expect(draw()).toHaveLength(3);
    spec.z = 0;
    tilt.rotation.x = 0.5;
    expect(draw()).toHaveLength(3);
    tilt.rotation.x = 0;
    expect(draw()).toHaveLength(0);
  });

  it('隠れている部品の影は写さず、1 つも出ていなければ描かない', () => {
    const { add, draw, seen } = setup();
    const a = add(STANDING);
    const b = add(STANDING);
    expect(seen()).toHaveLength(2);
    a.holder.visible = false;
    expect(seen()).toHaveLength(1);
    // 手に取っている間は body が隠れる
    b.body.visible = false;
    expect(draw()).toHaveLength(0);
    b.body.visible = true;
    expect(seen()).toHaveLength(1);
  });

  it('画像を見失っている間は描かない', () => {
    const { anchor, add, draw } = setup();
    add(STANDING);
    anchor.visible = false;
    expect(draw()).toHaveLength(0);
  });

  it('吹き出しのように、影を落とさない印の付いた物は写さない', () => {
    const { anchor, shadow, seen, add } = setup();
    add(STANDING);
    const bubble = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial());
    bubble.userData.noShadow = true;
    const holder = new THREE.Group();
    const body = new THREE.Group();
    holder.add(body.add(bubble));
    anchor.add(holder);
    shadow.add(STANDING, {
      holder,
      tilt: { rotation: { x: Math.PI / 2 } },
      body,
      height: 1,
      meshes: [bubble],
    });
    expect(seen()).toHaveLength(1);
  });
});

describe('影の形（R3・R6・R7）', () => {
  it('透ける所の絵と、いまの透明度を写す', () => {
    const { add, seen } = setup();
    const map = new THREE.Texture();
    const material = new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0.25 });
    add({ type: 'image', tilt: 90, z: 0 }, { material });
    const [twin] = seen();
    expect(twin?.material.map).toBe(map);
    expect(twin?.material.opacity).toBe(0.25);
    material.opacity = 1;
    expect(seen()[0]?.material.opacity).toBe(1);
  });

  it('重なった面の数だけ濃くならないよう、いちばん濃い所を残す', () => {
    const { add, seen } = setup();
    const green = new THREE.ShaderMaterial({ uniforms: {} });
    add(STANDING, { material: new THREE.MeshStandardMaterial() });
    add({ type: 'character', tilt: 90, z: 0 }, { material: green });
    for (const { material } of seen()) {
      expect(material.blending).toBe(THREE.CustomBlending);
      expect(material.blendEquation).toBe(THREE.MaxEquation);
    }
  });

  it.each([30, 45, 60, 70, 75, 76, 77, 80, 90])('角度 %i の板の影は、線につぶれない', (angle) => {
    const { add, seen } = setup();
    // 起こした板（板の上は、画像の面の上と手前の間を向く）
    const { mesh } = add({ type: 'image', tilt: angle, z: 0 });
    mesh.rotation.x = (angle * Math.PI) / 180;
    const [twin] = seen();
    const land = (y: number) => {
      const at = new THREE.Vector3(0, y, 0).applyMatrix4(twin?.matrixWorld);
      return at.y - 0.25 * at.z;
    };
    expect(Math.abs(land(0.5) - land(-0.5))).toBeGreaterThanOrEqual(0.2 - 1e-6);
  });

  it('黒の 34% の濃さで敷く', () => {
    expect(setup().shadow.object.material.fragmentShader).toContain('* 0.34;');
  });

  it('グリーンバックは、緑を抜く描き方のまま写す', () => {
    const { add, seen } = setup();
    const material = new THREE.ShaderMaterial({
      uniforms: { opacity: { value: 1 } },
      fragmentShader: 'void main() { discard; }',
    });
    add({ type: 'character', tilt: 90, z: 0 }, { material });
    const [twin] = seen();
    expect(twin?.material.fragmentShader).toBe(material.fragmentShader);
    // 映像と透明度は、同じ値を見る
    expect(twin?.material.uniforms).toBe(material.uniforms);
  });

  it('画像に重ねた動画の後、花火・周囲の演出・部品の前に敷き、押しても当たらない', () => {
    const { add, draw, shadow, anchor } = setup();
    add(STANDING);
    draw();
    const { object } = shadow;
    expect(anchor.children).toContain(object);
    expect(object.renderOrder).toBeGreaterThan(-5);
    // 見つけたときの光（-4.5）より下
    expect(object.renderOrder).toBeLessThan(-4.5);
    expect(object.material.depthWrite).toBe(false);
    anchor.updateMatrixWorld(true);
    const from = anchor.localToWorld(new THREE.Vector3(0, 0, 1));
    const to = anchor.localToWorld(new THREE.Vector3(0, 0, 0));
    const ray = new THREE.Raycaster(from, to.sub(from).normalize());
    expect(ray.intersectObject(object)).toEqual([]);
  });

  it('写した絵を縦横にぼかしてから敷き、描く先を画面に戻す', () => {
    const { add, draw, shadow, target } = setup();
    add(STANDING);
    const targets = draw().map((d) => d.target);
    expect(targets).toHaveLength(3);
    expect(targets.every((t) => t !== null)).toBe(true);
    expect(targets[2]).not.toBe(targets[1]);
    expect(shadow.object.material.uniforms.map.value).toBe(
      (targets[2] as { texture: unknown }).texture,
    );
    expect(target()).toBeNull();
  });

  it('同じ部品のままなら、敷く面の大きさが動きで細かく変わらない', () => {
    const { add, draw, shadow } = setup();
    const { holder } = add(STANDING, { x: 0.5, size: 0.4 });
    draw();
    const before = shadow.object.scale.x;
    // 中心の周りを回る
    for (let i = 0; i < 36; i++) {
      holder.position.set(0.5 * Math.cos(i / 6), 0.5 * Math.sin(i / 6), 0);
      draw();
      expect(shadow.object.scale.x).toBe(before);
    }
  });
});

describe('書き出すページと Claude への説明（R8・R9）', () => {
  it('ページが part-shadow.js を先に読む', () => {
    expect(renderImageTrackingPage(itConfig)).toContain(
      '<link rel="modulepreload" href="./part-shadow.js">',
    );
  });

  it('影が自動で付き、設定が無いことを伝える', () => {
    expect(SYSTEM_PROMPT).toContain('影は自動で付く');
    expect(SYSTEM_PROMPT).toContain('消す・濃さ・向きを変える設定は無い');
    expect(SYSTEM_PROMPT).toContain('3D の形にはいつも付く');
    // 作品全体ではなく、頼まれた部品で分ける（影の付く部品と付かない部品が混ざった作品があるため）
    expect(SYSTEM_PROMPT).toContain('影を付けたい・影が出ないと言われたら、頼まれた部品で決める');
    // 「寝かせた部品」と書くと、tilt が 0 でも影の付く物（浮かせた部品・3D の形）まで含んで読める
    expect(SYSTEM_PROMPT).not.toContain('寝かせた部品なら、書き出し直しても');
    // 前に書き出したページには、書き出し直すまで付かない
    expect(SYSTEM_PROMPT).toContain(
      '影の付く部品なら、まず同じ設定で set_image_tracking_config を呼んで書き出し直してから伝える',
    );
    expect(SYSTEM_PROMPT).toContain(
      '影の付かない部品と、書き出し直しても影が見えない部品なら、書き出し直しをくり返さず、z を上げて浮かせる提案をする',
    );
    // 3D の形は tilt を変えても見た目が変わらないため、どの部品にも効く z を勧める。影は黒いので、暗い画像の上では付いていても見えにくい
    expect(SYSTEM_PROMPT).toContain('かざす画像が暗いと影は見えにくいことも伝える');
    // 画像全体に重ねた動画は tilt・z を使わないので、起こす提案をしない
    expect(SYSTEM_PROMPT).toContain('画像全体に重ねた動画なら、付けられないと伝える');
    expect(SYSTEM_PROMPT).toContain('ほかの部品は、tilt が 0 で z が 0.02 以下なら付かない');
  });
});
