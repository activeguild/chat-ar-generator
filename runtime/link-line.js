// 置いた物どうしを順につなぐ点の線（docs/specs/ar360-link-line.md）
const TAU = Math.PI * 2;
const STEP = 0.042; // 点の間隔。始めの位置から見た角度（ラジアン）
const FEWEST = 3; // 間が狭くても、線に見えるように出したい点の数
const DOT = 0.0075; // 点の半径（距離に対する割合）。遠い所でも同じ大きさに見せる
const RIM = 1.5; // 白い縁の、点に対する大きさ
const SMALLEST = 0.4; // 点を小さくする限り。同じ方角に重なる 2 つでも、「歩いて近づく」で横から見える
const GROW_SECONDS = 0.8;
const FLOW_SECONDS = 1.6; // 点が、次の点の場所まで流れる時間
const MAX_DOTS = 75;
const SAMPLES = 24;

/** つなぐ物の番号を、つなぐ順に返す。周りを回る物と、見つけるゲームのはずれは飛ばす */
export function linkOrder(objects, findGame) {
  return objects.flatMap((o, i) => (o.orbit || (findGame && o.decoy) ? [] : [i]));
}

/** a から b へ、立ち位置（原点）の周りを近いほうへ回る道。k（0〜1）の場所を返す関数 */
export function linkPath(a, b) {
  const from = Math.atan2(a.x, -a.z);
  const turned = (((Math.atan2(b.x, -b.z) - from) % TAU) + TAU) % TAU;
  // 計算の誤差で、正反対の 2 つが左へ回らないように
  const sweep = turned > Math.PI + 1e-6 ? turned - TAU : turned;
  const near = Math.hypot(a.x, a.z);
  const far = Math.hypot(b.x, b.z);
  return (k) => {
    const angle = from + sweep * k;
    const distance = near + (far - near) * k;
    return {
      x: Math.sin(angle) * distance,
      y: a.y + (b.y - a.y) * k,
      z: -Math.cos(angle) * distance,
    };
  };
}

const apart = (p, q) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
const away = (p) => Math.hypot(p.x, p.y, p.z);
/** 始めの位置から見た向き（長さ 1） */
const toward = (p) => {
  const d = Math.max(1e-6, away(p));
  return { x: p.x / d, y: p.y / d, z: p.z / d };
};

/** 始めの位置から見た、2 つの場所の角度 */
const turnBetween = (p, q) => 2 * Math.asin(Math.min(1, apart(toward(p), toward(q)) / 2));

/**
 * a から b への点。a・b は { x, y, z, size }（size は物の大きさの倍率）。
 * flow は点の間隔に対する流れた割合（0〜1）、grown は線の伸びた割合（0〜1）。
 * それぞれの点は { x, y, z, k, radius }。両端の近くでは小さくして、点が急に現れたり消えたりしないようにする
 */
export function linkDots(a, b, flow = 0, grown = 1) {
  const at = linkPath(a, b);
  const points = Array.from({ length: SAMPLES + 1 }, (_, i) => at(i / SAMPLES));
  let seen = 0;
  let length = 0;
  for (let i = 0; i < SAMPLES; i++) {
    length += apart(points[i], points[i + 1]);
    // 奥行きの向きに進む分は、見た目の長さに入れない（入れると、点が詰まってくっつく）
    seen += turnBetween(points[i], points[i + 1]);
  }
  if (length === 0) return [];
  const [before, after] = [0.6 * a.size + 0.12, 0.6 * b.size + 0.12];
  // 物の間が狭いときは、すき間を詰めて道の半分には点を残す（物の中に入った点は、物に隠れる）
  const fit = Math.min(1, (length * 0.5) / (before + after));
  const start = (before * fit) / length;
  const end = 1 - (after * fit) / length;
  const count = Math.min(
    MAX_DOTS,
    Math.max(Math.ceil(FEWEST / (end - start)), Math.round(seen / STEP)),
  );
  const tip = Math.min(end, start + (end - start) * grown);
  const dots = [];
  for (let i = 0; i < count; i++) {
    const k = (i + flow) / count;
    const edge = Math.min(k - start, tip - k) * count;
    if (edge <= 0) continue;
    const p = at(k);
    // 見た目の間隔が狭い所では、隣の点と白い縁がくっつかない大きさまで小さくする
    const room = turnBetween(at(k - 0.5 / count), at(k + 0.5 / count)) / (2 * DOT * RIM * 1.2);
    const size = DOT * Math.min(1, Math.max(SMALLEST, room));
    dots.push({ ...p, k, radius: size * away(p) * Math.min(1, edge) });
  }
  return dots;
}

const PALEST = 184; // 赤・緑・青のいちばん小さい成分が、これより大きい色は白く見える

/** 点の色。白に近い色は少し暗くする（明るい景色の上で、白い縁とも景色とも見分けられなくなるため） */
export function dotColor(color) {
  const parts = [color >> 16, (color >> 8) & 255, color & 255];
  const dim = Math.min(1, PALEST / Math.max(1, Math.min(...parts)));
  return parts.reduce((hex, part) => hex * 256 + Math.round(part * dim), 0);
}

/**
 * 線を world に足し、毎コマ呼ぶ update(dt) を返す。つなげる物が 2 つに満たなければ null。
 * place(i) は i 番目の物の { x, y, z, size }、color(i) はその色、ready(i) は線を出してよいか。
 * still なら、伸びる動き・流れる動きを付けない
 */
export function createLinkLine(THREE, world, { order, place, color, ready, still }) {
  if (order.length < 2) return null;
  const pairs = order.slice(1).map((to, n) => ({ from: order[n], to, grown: 0 }));
  const geometry = new THREE.IcosahedronGeometry(1, 2);
  const layer = (options) => {
    const material = new THREE.MeshBasicMaterial({ toneMapped: false, ...options });
    const mesh = new THREE.InstancedMesh(geometry, material, pairs.length * MAX_DOTS);
    // 点は毎コマ動くので、始めの範囲で「画面の外」と決めさせない
    mesh.frustumCulled = false;
    mesh.count = 0;
    world.add(mesh);
    return mesh;
  };
  const dots = layer({});
  // 裏の面だけを描いた一回り大きい球が、点のまわりの縁に見える
  const rims = layer({ color: 0xffffff, side: THREE.BackSide });
  const matrix = new THREE.Matrix4();
  const first = new THREE.Color();
  const last = new THREE.Color();
  const mixed = new THREE.Color();
  let flow = 0;
  return {
    update(dt) {
      if (!still) flow = (flow + dt / FLOW_SECONDS) % 1;
      let n = 0;
      for (const pair of pairs) {
        if (!ready(pair.from) || !ready(pair.to)) {
          pair.grown = 0;
          continue;
        }
        pair.grown = still ? 1 : Math.min(1, pair.grown + dt / GROW_SECONDS);
        first.set(dotColor(color(pair.from)));
        last.set(dotColor(color(pair.to)));
        for (const dot of linkDots(place(pair.from), place(pair.to), flow, pair.grown)) {
          for (const [mesh, scale] of [
            [dots, 1],
            [rims, RIM],
          ]) {
            matrix.makeScale(dot.radius * scale, dot.radius * scale, dot.radius * scale);
            matrix.setPosition(dot.x, dot.y, dot.z);
            mesh.setMatrixAt(n, matrix);
          }
          dots.setColorAt(n, mixed.lerpColors(first, last, dot.k));
          n++;
        }
      }
      dots.count = n;
      rims.count = n;
      if (n === 0) return;
      dots.instanceMatrix.needsUpdate = true;
      dots.instanceColor.needsUpdate = true;
      rims.instanceMatrix.needsUpdate = true;
    },
  };
}
