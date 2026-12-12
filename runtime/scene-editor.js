// チャット画面の「3D の編集」の中央の 3D ビュー（床のグリッドを外から見る）。生成ページには入れない。
// チャット画面とは postMessage でやりとりする:
//   受け取る: { source: 'ar360-editor-host', type: 'state', state: { objects, placements, selected, mode, ambientSelected, ambient } }
//   送る:     { source: 'ar360-editor', type: 'ready' | 'select' | 'transform' | 'mode', ... }
//            select は { index: 番号 | null }（オブジェクト・選択を外す）か { target: 'ambient' }（パーティクル）
// 位置は体験する人が原点（X は右・Y は上・Z は手前が正）。高さ 0 が目の高さ。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { TransformControls } from 'three/addons/TransformControls.js';
import { createAmbient } from './ambient.js';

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
};

let state = JSON.parse(document.getElementById('editor-state').textContent);

// srcdoc のページは開いたチャット画面のオリジンを引き継ぐ（window.origin）。そこにだけ送る
function tell(message) {
  window.parent.postMessage({ source: 'ar360-editor', ...message }, window.origin);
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
gizmo.addEventListener('dragging-changed', (e) => {
  orbit.enabled = !e.value;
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

function build() {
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
    const rad = place.azimuth * DEG;
    holder.position.set(
      Math.sin(rad) * place.distance,
      place.height,
      -Math.cos(rad) * place.distance,
    );
    const color = new THREE.Color(spec.color);
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.35,
      metalness: 0.1,
      emissive: color,
      emissiveIntensity: i === state.selected ? 0.6 : 0.12,
    });
    const mesh = new THREE.Mesh(GEOMETRIES[spec.shape](), mat);
    mesh.userData.index = i;
    const body = new THREE.Group();
    body.scale.setScalar(place.scale);
    const turn = spec.rotation ?? { x: 0, y: 0, z: 0 };
    body.rotation.set(turn.x * DEG, turn.y * DEG, turn.z * DEG);
    body.add(mesh);
    holder.add(body);
    if (spec.label) {
      const label = makeLabel(spec.label);
      label.position.y = 0.5 + 0.5 * place.scale;
      holder.add(label);
    }
    scene.add(holder);
    return { holder, body, mesh, mat };
  });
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
  if (state.mode === 'translate') clampPosition(item.holder.position);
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

// オブジェクトを押して選ぶ。そのままドラッグすると床と平行に滑らせる。
// 何も無いところを押すと、粒に当たればパーティクルを選び、当たらなければ選択を外す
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
  // ギズモの矢印・輪を掴んでいるときは TransformControls に任せる。右・中ボタンは視点の移動・ズームに任せる
  if (gizmo.axis !== null || e.button !== 0) return;
  rayAt(e);
  const hit = ray.intersectObjects(items.map((o) => o.mesh))[0];
  const index = hit ? hit.object.userData.index : null;
  // 粒は動き続けるので、狙った瞬間（押したとき）の位置で当たりを見る
  const onAmbient = index === null && hitsAmbient(e);
  press = { x: e.clientX, y: e.clientY, index, onAmbient, moved: false };
  if (index !== null) {
    orbit.enabled = false;
    if (index !== state.selected) {
      state.selected = index;
      state.ambientSelected = false;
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
});
window.addEventListener('pointerup', (e) => {
  if (press === null) return;
  const { index, onAmbient, moved, x, y } = press;
  press = null;
  orbit.enabled = true;
  if (index !== null && moved) sendTransform(index);
  // オブジェクトの無いところを押して、ほとんど動かさずに離したとき（回り込みのドラッグでは何もしない）。
  // 粒に当たればパーティクルを選び、当たらなければ選択を外す。オブジェクトは押した時点で選んでいるので、重なればオブジェクトが勝つ
  if (index !== null || Math.hypot(e.clientX - x, e.clientY - y) >= 4) return;
  // シーンの項目（背景など）を選んでいるときは、空いた所のクリックで外さない
  if (!onAmbient && state.selected === null && !state.ambientSelected) return;
  state.selected = null;
  state.ambientSelected = onAmbient;
  highlight();
  attachGizmo();
  tell(onAmbient ? { type: 'select', target: 'ambient' } : { type: 'select', index: null });
});

// 粒は画面上で数 px しかなく、桜・紙吹雪の板は回って横を向くので、三角形との交差では当たらない。
// 粒ごとに画面上の位置と見た目の半径を出し、押した所との距離で当たりを決める。
// 初期の視点では粒が 2〜3 px しかないので、見た目より HIT_MARGIN_PX だけ広げる（決定 141）。
// 雪が多いと空いた所のクリックでもパーティクルが選ばれやすくなるが、選びやすさを優先した
const HIT_MARGIN_PX = 6;
function hitsAmbient(e) {
  if (ambient === null) return false;
  const rect = renderer.domElement.getBoundingClientRect();
  const px = e.clientX - rect.left;
  const py = e.clientY - rect.top;
  const halfH = rect.height / 2;
  const tanHalf = Math.tan((camera.fov / 2) * DEG);
  const local = new THREE.Vector3();
  const world = new THREE.Vector3();
  const view = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  // 1 m 先の 1 m が何 px になるか（点は PointsMaterial の size が画面の高さの半分を基準にした px）
  const hitAt = (radiusPerDepth, object) => {
    world.copy(local).applyMatrix4(object.matrixWorld);
    view.copy(world).applyMatrix4(camera.matrixWorldInverse);
    const depth = -view.z;
    if (depth <= camera.near) return false;
    world.project(camera);
    const sx = ((world.x + 1) / 2) * rect.width;
    const sy = ((1 - world.y) / 2) * rect.height;
    const radius = radiusPerDepth / depth + HIT_MARGIN_PX;
    return Math.hypot(sx - px, sy - py) <= radius;
  };
  let hit = false;
  ambient.object.traverse((o) => {
    if (hit) return;
    if (o.isPoints) {
      const pos = o.geometry.attributes.position;
      const perDepth = (o.material.size / 2) * halfH;
      for (let i = 0; i < pos.count && !hit; i++) {
        local.fromBufferAttribute(pos, i);
        hit = hitAt(perDepth, o);
      }
    } else if (o.isInstancedMesh) {
      if (o.geometry.boundingSphere === null) o.geometry.computeBoundingSphere();
      const perDepth = (o.geometry.boundingSphere.radius * halfH) / tanHalf;
      for (let i = 0; i < o.count && !hit; i++) {
        o.getMatrixAt(i, matrix);
        local.setFromMatrixPosition(matrix);
        hit = hitAt(perDepth, o);
      }
    }
  });
  return hit;
}

function highlight() {
  items.forEach((o, i) => {
    o.mat.emissiveIntensity = i === state.selected ? 0.6 : 0.12;
  });
}

// W・E・R で移動・向き・大きさを切り替える（8th Wall などのエディタと同じ）
const KEYS = { w: 'translate', e: 'rotate', r: 'scale' };
window.addEventListener('keydown', (e) => {
  const mode = KEYS[e.key.toLowerCase()];
  if (mode === undefined || e.metaKey || e.ctrlKey || e.altKey) return;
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
    reduceMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  });
  if (ambient) scene.add(ambient.object);
}

window.addEventListener('message', (event) => {
  if (event.source !== window.parent || event.origin !== window.origin) return;
  const data = event.data;
  if (data?.source !== 'ar360-editor-host' || data.type !== 'state') return;
  state = data.state;
  build();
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

// THREE.Clock は three 0.187 で非推奨になり、作るたびに警告を出すため performance.now() で測る
let last = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now();
  // タブが裏にあった間の時間で粒が一気に動かないよう、1 フレームの進みを抑える
  ambient?.update(Math.min((now - last) / 1000, 0.05));
  last = now;
  orbit.update();
  renderer.render(scene, camera);
});
tell({ type: 'ready' });
