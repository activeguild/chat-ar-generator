// チャット画面の「3D の編集」の中央の 3D ビュー（床のグリッドを外から見る）。生成ページには入れない。
// チャット画面とは postMessage でやりとりする:
//   受け取る: { source: 'ar360-editor-host', type: 'state', state: { objects, placements, selected, mode, ambient, revision } }
//   送る:     { source: 'ar360-editor', type: 'ready' | 'select' | 'transform' | 'mode' | 'facing', ... }
// 位置は体験する人が原点（X は右・Y は上・Z は手前が正）。高さ 0 が目の高さ。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { TransformControls } from 'three/addons/TransformControls.js';
import { createAmbient } from './ambient.js';
import {
  addAccents,
  balloonGeometry,
  cakeGeometry,
  carGeometry,
  christmasTreeGeometry,
  darumaGeometry,
  faceViewer,
  flatGeometry,
  GLOW_EMISSIVE,
  giftGeometry,
  glowHalo,
  houseGeometry,
  snowmanGeometry,
  treasureChestGeometry,
  trophyGeometry,
} from './shapes.js';

const DEG = Math.PI / 180;
const EYE_HEIGHT = 1.6;
const MIN_DISTANCE = 1;
const MAX_DISTANCE = 20;
const MIN_HEIGHT = -2;
const MAX_HEIGHT = 5;

const GEOMETRIES = {
  torusKnot: () => new THREE.TorusKnotGeometry(0.38, 0.13, 96, 12),
  icosahedron: () => new THREE.IcosahedronGeometry(0.55, 0),
  octahedron: () => new THREE.OctahedronGeometry(0.6, 0),
  torus: () => new THREE.TorusGeometry(0.45, 0.16, 16, 48),
  dodecahedron: () => new THREE.DodecahedronGeometry(0.55, 0),
  cone: () => new THREE.ConeGeometry(0.5, 0.95, 5),
  box: () => new THREE.BoxGeometry(0.75, 0.75, 0.75),
  sphere: () => new THREE.SphereGeometry(0.5, 32, 16),
  tetrahedron: () => new THREE.TetrahedronGeometry(0.65, 0),
  heart: () => flatGeometry(THREE, 'heart', 1),
  star: () => flatGeometry(THREE, 'star', 1),
  crescent: () => flatGeometry(THREE, 'crescent', 1),
  gem: () => flatGeometry(THREE, 'gem', 1),
  coin: () => flatGeometry(THREE, 'coin', 1),
  flower: () => flatGeometry(THREE, 'flower', 1),
  arrow: () => flatGeometry(THREE, 'arrow', 1),
  fish: () => flatGeometry(THREE, 'fish', 1),
  bird: () => flatGeometry(THREE, 'bird', 1),
  balloon: () => balloonGeometry(THREE, 1.2, -0.7),
  gift: () => giftGeometry(THREE, 1, -0.5),
  christmasTree: () => christmasTreeGeometry(THREE, 1, -0.5),
  daruma: () => darumaGeometry(THREE, 1, -0.5),
  cake: () => cakeGeometry(THREE, 1, -0.5),
  treasureChest: () => treasureChestGeometry(THREE, 1, -0.5),
  snowman: () => snowmanGeometry(THREE, 1, -0.5),
  trophy: () => trophyGeometry(THREE, 1, -0.5),
  house: () => houseGeometry(THREE, 1, -0.5),
  car: () => carGeometry(THREE, 1.1, -0.25),
};

let state = JSON.parse(document.getElementById('editor-state').textContent);

// srcdoc のページは開いたチャット画面のオリジンを引き継ぐ（window.origin）。そこにだけ送る
function tell(message) {
  window.parent.postMessage(
    { source: 'ar360-editor', revision: state.revision, ...message },
    window.origin,
  );
}

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x20232a);
scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.2));
const sun = new THREE.DirectionalLight(0xffffff, 1.4);
sun.position.set(5, 10, 4);
scene.add(sun);

const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 500);
// 半径 20 m の円が入るくらい引いて見下ろす（寄るのはホイールで）
camera.position.set(16, 26, 36);

// 床（目の高さから EYE_HEIGHT 下）のグリッドと、距離の下限・上限の円
const floorY = -EYE_HEIGHT;
const grid = new THREE.GridHelper(44, 44, 0x6b7280, 0x3a3f4a);
grid.position.y = floorY;
scene.add(grid);
function ring(radius, color) {
  const points = [];
  for (let i = 0; i <= 128; i += 1) {
    const a = (i / 128) * Math.PI * 2;
    points.push(new THREE.Vector3(Math.cos(a) * radius, floorY + 0.01, Math.sin(a) * radius));
  }
  const line = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.8 }),
  );
  scene.add(line);
}
ring(MIN_DISTANCE, 0xf2a541);
ring(MAX_DISTANCE, 0xf2a541);

// 体験する人の立ち位置（カメラの印）。正面（-Z）を向く
const viewer = new THREE.Group();
const lens = new THREE.Mesh(
  new THREE.ConeGeometry(0.25, 0.5, 4),
  new THREE.MeshStandardMaterial({ color: 0x2e6be5 }),
);
lens.rotation.x = -Math.PI / 2;
lens.position.z = -0.2;
viewer.add(lens);
viewer.add(
  new THREE.Mesh(
    new THREE.BoxGeometry(0.4, 0.3, 0.3),
    new THREE.MeshStandardMaterial({ color: 0x2e6be5 }),
  ),
);
const stand = new THREE.Mesh(
  new THREE.CylinderGeometry(0.03, 0.03, EYE_HEIGHT),
  new THREE.MeshStandardMaterial({ color: 0x9aa3b2 }),
);
stand.position.y = -EYE_HEIGHT / 2;
viewer.add(stand);
scene.add(viewer);

const orbit = new OrbitControls(camera, renderer.domElement);
orbit.target.set(0, floorY + 1, 0);
orbit.enableDamping = true;
orbit.maxDistance = 80;
orbit.minDistance = 2;
orbit.update();

const gizmo = new TransformControls(camera, renderer.domElement);
gizmo.setSize(0.9);
scene.add(gizmo.getHelper());
// 最後に知らせた、見ている向き（tellFacing）
let facing;
// 押したポインターと、ギズモを掴んでいるポインター（掴んでいなければ null）。別の指が触れることもあるので区別する
let pressed = null;
let grabbing = null;
window.addEventListener(
  'pointerdown',
  (e) => {
    pressed = e.pointerId;
  },
  true,
);
// ギズモで掴んでいる間に届いた state。描き直すとギズモが外れて、ついて来なくなるので、離すまで待たせる
let heldState = null;
gizmo.addEventListener('dragging-changed', (e) => {
  orbit.enabled = !e.value;
  grabbing = e.value ? pressed : null;
  tellFacing();
  if (e.value || heldState === null) return;
  state = heldState;
  heldState = null;
  show();
  buildAmbient();
});

function makeLabel(text) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(251,247,239,0.92)';
  g.beginPath();
  g.roundRect(8, 8, 240, 80, 40);
  g.fill();
  g.fillStyle = '#14213D';
  g.font = '700 40px "Hiragino Sans", "Noto Sans JP", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 128, 50, 230);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
  sprite.scale.set(1.3, 0.49, 1);
  return sprite;
}

/** @type {{ holder: THREE.Group, body: THREE.Group, mesh: THREE.Mesh, mat: THREE.MeshStandardMaterial }[]} */
let items = [];

function clampPosition(p) {
  const horizontal = Math.hypot(p.x, p.z);
  if (horizontal < 1e-6) {
    p.set(0, p.y, -MIN_DISTANCE);
  } else {
    const d = Math.min(MAX_DISTANCE, Math.max(MIN_DISTANCE, horizontal));
    p.x *= d / horizontal;
    p.z *= d / horizontal;
  }
  p.y = Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, p.y));
}

/** 選んだ物は明るくして見分ける。光らせた物（glow）は生成ページと同じく強く光らせ、選ぶとさらに明るくする */
function emissiveOf(i) {
  const selected = i === state.selected;
  if (state.objects[i].glow === true) return selected ? 1 : GLOW_EMISSIVE;
  return selected ? 0.6 : 0.12;
}

/** 場所・向き・大きさを、いまの state に合わせる */
function pose({ holder, body }, i) {
  const spec = state.objects[i];
  const place = state.placements[i];
  setPlace(holder, spec, place);
  body.scale.setScalar(place.scale);
  const turn = spec.rotation ?? { x: 0, y: 0, z: 0 };
  body.rotation.set(turn.x * DEG, turn.y * DEG, turn.z * DEG);
}

function setPlace(holder, spec, place) {
  const rad = place.azimuth * DEG;
  holder.position.set(
    Math.sin(rad) * place.distance,
    place.height,
    -Math.cos(rad) * place.distance,
  );
  faceViewer(spec.shape, holder);
}

/** 場所と向きのほかに、物を作り直す値（形・色・ラベル・大きさなど） */
const partsOf = ({ objects, placements }) =>
  JSON.stringify([
    objects.map((o) => [o.shape, o.color, o.glow, o.label]),
    placements.map((p) => p.scale),
  ]);
let builtParts = '';

/** state を映す。場所や選択だけが変わったときは、物を作り直さない（矢印キーを押し続けると 1 秒に 30 回ほど届く） */
function show() {
  if (partsOf(state) !== builtParts) {
    build();
    return;
  }
  // 付け直すと、ギズモで掴んでいた物を離したことになる
  gizmo.detach();
  items.forEach(pose);
  highlight();
  attachGizmo();
}

function build() {
  builtParts = partsOf(state);
  gizmo.detach();
  for (const o of items) {
    scene.remove(o.holder);
    o.holder.traverse((n) => {
      n.geometry?.dispose();
      n.material?.map?.dispose();
      n.material?.dispose();
    });
  }
  items = state.objects.map((spec, i) => {
    const place = state.placements[i];
    const holder = new THREE.Group();
    const color = new THREE.Color(spec.color);
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.35,
      metalness: 0.1,
      emissive: color,
      emissiveIntensity: emissiveOf(i),
    });
    const mesh = new THREE.Mesh(GEOMETRIES[spec.shape](), mat);
    addAccents(THREE, mesh, spec.color);
    mesh.userData.index = i;
    const body = new THREE.Group();
    body.add(mesh);
    holder.add(body);
    // 編集中は形と位置を見るので、光の輪は明滅させない
    if (spec.glow === true) holder.add(glowHalo(THREE, spec.color, place.scale));
    if (spec.label) {
      const label = makeLabel(spec.label);
      label.position.y = 0.5 + 0.5 * place.scale;
      holder.add(label);
    }
    scene.add(holder);
    return { holder, body, mesh, mat };
  });
  items.forEach(pose);
  attachGizmo();
}

function attachGizmo() {
  const item = state.selected === null ? undefined : items[state.selected];
  if (item === undefined) {
    gizmo.detach();
    return;
  }
  gizmo.setMode(state.mode);
  gizmo.setSpace(state.mode === 'translate' ? 'world' : 'local');
  gizmo.attach(state.mode === 'translate' ? item.holder : item.body);
}

function sendTransform(index) {
  const o = items[index];
  if (o === undefined) return;
  const r = o.body.rotation;
  tell({
    type: 'transform',
    index,
    position: { x: o.holder.position.x, y: o.holder.position.y, z: o.holder.position.z },
    rotation: { x: r.x / DEG, y: r.y / DEG, z: r.z / DEG },
    scale: o.body.scale.x,
  });
}

// ギズモで動かしている間: 位置は 1〜20 m・高さの範囲で止め、大きさは 3 軸をそろえる
let scaleBefore = 1;
gizmo.addEventListener('mouseDown', () => {
  const item = items[state.selected];
  scaleBefore = item ? item.body.scale.x : 1;
});
gizmo.addEventListener('objectChange', () => {
  const item = items[state.selected];
  if (item === undefined) return;
  if (state.mode === 'translate') {
    clampPosition(item.holder.position);
    faceViewer(state.objects[state.selected].shape, item.holder);
  }
  if (state.mode === 'scale') {
    const s = item.body.scale;
    const changed = [s.x, s.y, s.z].reduce((a, b) =>
      Math.abs(b - scaleBefore) > Math.abs(a - scaleBefore) ? b : a,
    );
    s.setScalar(Math.min(3, Math.max(0.2, changed)));
  }
});
gizmo.addEventListener('mouseUp', () => {
  if (state.selected !== null) sendTransform(state.selected);
});

// オブジェクトを押して選ぶ。そのままドラッグすると床と平行に滑らせる。何も無いところを押すと選択を外す
const pointer = new THREE.Vector2();
const ray = new THREE.Raycaster();
let press = null;
function rayAt(e) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.set(
    ((e.clientX - rect.left) / rect.width) * 2 - 1,
    -((e.clientY - rect.top) / rect.height) * 2 + 1,
  );
  ray.setFromCamera(pointer, camera);
}
renderer.domElement.addEventListener('pointerdown', (e) => {
  // ギズモの矢印・輪を掴んでいるときは TransformControls に任せる
  if (gizmo.axis !== null) return;
  rayAt(e);
  const hit = ray.intersectObjects(items.map((o) => o.mesh))[0];
  const index = hit ? hit.object.userData.index : null;
  press = { id: e.pointerId, x: e.clientX, y: e.clientY, index, moved: false };
  tellFacing();
  if (index !== null) {
    orbit.enabled = false;
    if (index !== state.selected) {
      state.selected = index;
      highlight();
      attachGizmo();
      tell({ type: 'select', index });
    }
    press.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -items[index].holder.position.y);
  }
});
renderer.domElement.addEventListener('pointermove', (e) => {
  if (press === null || press.index === null) return;
  if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < 4 && !press.moved) return;
  press.moved = true;
  rayAt(e);
  const point = new THREE.Vector3();
  if (ray.ray.intersectPlane(press.plane, point) === null) return;
  const holder = items[press.index].holder;
  holder.position.set(point.x, holder.position.y, point.z);
  clampPosition(holder.position);
  faceViewer(state.objects[press.index].shape, holder);
});
window.addEventListener('pointerup', (e) => {
  if (press === null) return;
  const { index, moved, x, y } = press;
  press = null;
  orbit.enabled = true;
  if (index !== null && moved) sendTransform(index);
  // 何も無いところを押して、ほとんど動かさずに離したら選択を外す（回り込みのドラッグでは外さない）
  if (index === null && Math.hypot(e.clientX - x, e.clientY - y) < 4 && state.selected !== null) {
    state.selected = null;
    highlight();
    attachGizmo();
    tell({ type: 'select', index: null });
  }
});

// タッチやペンの操作を OS に取り消されると pointerup が来ない。掴んだままにせず、いまの場所で離したことにする
window.addEventListener('pointercancel', (e) => {
  if (e.pointerId === grabbing) gizmo.pointerUp(null);
  if (press?.id !== e.pointerId) return;
  const { index, moved } = press;
  press = null;
  orbit.enabled = true;
  if (index !== null && moved) sendTransform(index);
});

function highlight() {
  items.forEach((o, i) => {
    o.mat.emissiveIntensity = emissiveOf(i);
  });
}

// W・E・R で移動・向き・大きさを切り替える（8th Wall などのエディタと同じ）
const KEYS = { w: 'translate', e: 'rotate', r: 'scale' };
window.addEventListener('keydown', (e) => {
  const mode = KEYS[e.key.toLowerCase()];
  // ギズモで掴んでいる間に替えると、掴んだときの値を別の操作の始まりとみなして、向きや大きさが崩れる
  if (mode === undefined || gizmo.dragging || e.metaKey || e.ctrlKey || e.altKey) return;
  state.mode = mode;
  attachGizmo();
  tell({ type: 'mode', mode });
});

// 周囲の演出。設定が変わったときだけ作り直す（選択や移動のたびに作り直すと粒が最初からになる）
let ambient = null;
let ambientKey = '';
function buildAmbient() {
  const key = JSON.stringify(state.ambient ?? null);
  if (key === ambientKey) return;
  ambientKey = key;
  if (ambient) {
    scene.remove(ambient.object);
    ambient.dispose();
  }
  ambient = createAmbient(THREE, state.ambient, {
    place: 'editor',
    reduceMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  });
  if (ambient) scene.add(ambient.object);
}

// 矢印キーを押し続けている間、動かした後の state を待って、描かずに飛ばしたコマ数。待っていなければ null。
// 描画が重い端末では、キーと描画が先に回されて message が届かず、離すまで物が止まって見える
let skipped = null;
// 届いた state をまだ描いていない。次のキーが先に来ても、必ず 1 コマ描いてから待つ
let undrawn = false;
const MAX_SKIPPED = 10;
window.addEventListener('keydown', (e) => {
  // defaultPrevented は、チャット画面が動かすキーとして受けた印
  if (undrawn || !e.repeat || !e.defaultPrevented || !e.key.startsWith('Arrow')) return;
  skipped ??= 0;
});
window.addEventListener('keyup', () => {
  skipped = null;
});

window.addEventListener('message', (event) => {
  if (event.source !== window.parent || event.origin !== window.origin) return;
  const data = event.data;
  if (data?.source !== 'ar360-editor-host' || data.type !== 'state') return;
  skipped = null;
  undrawn = true;
  // ドラッグの途中で元に戻した。掴んでいた番号が別の物を指すこともあるので、離すまで何も動かさない
  if (press !== null && press.index !== null && data.state.revision !== state.revision) {
    press = { ...press, x: Number.POSITIVE_INFINITY, index: null, moved: false };
  }
  // 元に戻したとき（revision が違う）は、掴んだままにせず描き直す
  if (gizmo.dragging && data.state.revision === state.revision) {
    heldState = data.state;
    // 向き・大きさを変えている間は、場所だけ先に合わせる（離したときに、古い場所を送り返さないように）
    if (state.mode !== 'translate') {
      items.forEach(({ holder }, i) => {
        const place = heldState.placements[i];
        if (place) setPlace(holder, state.objects[i], place);
      });
    }
    return;
  }
  heldState = null;
  state = data.state;
  show();
  buildAmbient();
});

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();
build();
buildAmbient();

// 矢印キーで物を動かす向きを、チャット画面が決めるために、見ている向きを知らせる（変わったときだけ）。
// 手前から見るのが 0 で、右へ 90 度回るごとに 1。物をドラッグしている間は null で、キーでは動かさせない
function tellFacing() {
  const dragging = gizmo.dragging || (press !== null && press.index !== null);
  const quarter = Math.round(orbit.getAzimuthalAngle() / (Math.PI / 2));
  const turn = dragging ? null : (quarter + 4) % 4;
  if (turn === facing) return;
  facing = turn;
  tell({ type: 'facing', turn });
}

// THREE.Clock は three 0.187 で非推奨になり、作るたびに警告を出すため performance.now() で測る
let last = performance.now();
renderer.setAnimationLoop(() => {
  undrawn = false;
  // 上限まで待っても届かなければ（範囲の端で動かないなど）、届くかキーを離すまで、もう待たない
  if (skipped !== null && skipped < MAX_SKIPPED) {
    skipped += 1;
    return;
  }
  const now = performance.now();
  // タブが裏にあった間の時間で粒が一気に動かないよう、1 フレームの進みを抑える
  ambient?.update(Math.min((now - last) / 1000, 0.05));
  last = now;
  orbit.update();
  tellFacing();
  renderer.render(scene, camera);
});
tell({ type: 'ready' });
