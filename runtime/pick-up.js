// 押した物を手に取って見る（360 度は docs/specs/ar360-pick-up.md、画像トラッキングは part-pick-up.md）。
// 物をカメラの前に引き寄せ、なぞった向きに回す。
// 360 度（createHand）では、物は場面の中の置き場所（holder）に付いたまま、中の body の位置・大きさ・向きだけを変える。
// 戻す場所を覚えなくても、周りを回る物は、いま回っているはずの場所へ戻る

export const PICK_SECONDS = 0.45;
// 近くの大きい物に埋もれないよう、カメラが描ける近さ（0.1 m）に掛からない範囲で、できるだけ手前
const HOLD_DISTANCE = 0.3;
// 画面の短い辺に対する、手に取った物の大きさ
const HOLD_SIZE = 0.55;
// 1 px なぞったときに回る角度（ラジアン）
const TURN_PER_PX = Math.PI / 360;

const smooth = (k) => k * k * (3 - 2 * k);
/** 何周もした角度を、同じ向きの -π〜π に直す（戻すときに巻き戻って見えないように） */
const fold = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

// 画像トラッキングで手に取った写真が収まる、画面の幅・高さに対する割合（docs/specs/part-pick-up.md の決定 4）
const PHOTO_SIZE = { width: 0.85, height: 0.6 };
/** 左右に回した写真の手前の端が占めてよい、画面の高さに対する割合。横長の画面では、端が目に迫って上下が切れやすい */
const PHOTO_EDGE = 0.9;
// 画像トラッキングで手に取った物を、2 本の指で大きくできる倍率（docs/specs/part-pick-up-zoom.md）
const MAX_ZOOM = 4;
/** 手に取った・戻した直後の、続けて押した 2 回目を受けない長さ（ミリ秒） */
const DOUBLE_TAP_MS = 600;

/** 360 度で手に取っている間の案内 */
export function handGuide(label) {
  return `${label ? `「${label}」` : ''}なぞると回せます。もう一度押すと戻ります。`;
}

/** 飾りも含めた形の点（中心からの位置）と、中心、いちばん長い辺。どれも形の座標 */
function outlineOf(T, mesh) {
  const points = [];
  for (const part of [mesh, ...mesh.children]) {
    if (part !== mesh) part.updateMatrix();
    const { position } = part.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const point = new T.Vector3().fromBufferAttribute(position, i);
      points.push(part === mesh ? point : point.applyMatrix4(part.matrix));
    }
  }
  const box = new T.Box3().setFromPoints(points);
  const center = box.getCenter(new T.Vector3());
  const { x, y, z } = box.getSize(new T.Vector3());
  for (const point of points) point.sub(center);
  return { points, center, size: Math.max(x, y, z) };
}

/**
 * 手元の距離で、turn の向きから見た形の幅・高さの長いほうが span（m）に見える倍率。
 * 手前に出た面ほど大きく見える分も数える。真横を向けた薄い板は大きくしすぎないよう、いちばん長い辺でも抑える
 */
function fitScale(T, { points, size }, turn, span) {
  const turned = points.map((p) => new T.Vector3().copy(p).applyQuaternion(turn));
  const most = span / size;
  let scale = most;
  // 倍率を変えると手前に出る量も変わり、式 1 つでは決まらないので、映る大きさを測っては直す（数回で落ち着く）
  for (let i = 0; i < 8; i++) {
    const seen = new T.Box2();
    const at = new T.Vector2();
    for (const { x, y, z } of turned) {
      seen.expandByPoint(at.set(x, y).multiplyScalar(scale / (1 - (z * scale) / HOLD_DISTANCE)));
    }
    const { x, y } = seen.getSize(at);
    scale = Math.min(most, (scale * span) / Math.max(x, y));
  }
  return scale;
}

/**
 * fov = 拡大していないときの縦の画角（度）。拡大したら大きく見えるよう、大きさはいつもこれで決める。
 * instant なら動かさずにすぐ切り替える
 */
export function createHand(T, { camera, fov, instant }) {
  let item = null;
  // 手に取っている物と、戻っている途中の物
  const grabbed = new Set();
  const place = new T.Vector3();
  const offset = new T.Vector3();
  const facing = new T.Quaternion();
  const drag = new T.Quaternion();
  const RIGHT = new T.Vector3(1, 0, 0);
  const UP = new T.Vector3(0, 1, 0);

  function showSigns(o, visible) {
    if (o.label) o.label.visible = visible;
    if (o.halo) o.halo.visible = visible;
  }

  function finish(o) {
    o.mesh.rotation.set(o.grab.spun.x, o.grab.spun.y, 0);
    o.body.position.set(0, 0, 0);
    o.grab = null;
    grabbed.delete(o);
    showSigns(o, true);
  }

  /** いつもの姿（body の大きさと向き）を入れ直した後に呼び、手元の姿と割合 k で混ぜる */
  function pose(o) {
    const { k, spun, outline, turn } = o.grab;
    const e = smooth(k);
    o.mesh.rotation.set(spun.x * (1 - e), spun.y * (1 - e), 0);
    if (o.grab.aspect !== camera.aspect) {
      const height = 2 * HOLD_DISTANCE * Math.tan((fov * Math.PI) / 360);
      const span = HOLD_SIZE * height * Math.min(1, camera.aspect);
      o.grab.aspect = camera.aspect;
      o.grab.scale = fitScale(T, outline, o.turn, span);
    }
    const { scale } = o.grab;
    // 見ている人から見た向きを、置き場所から見た向きに直す
    o.holder.getWorldQuaternion(facing).invert();
    facing.multiply(camera.quaternion).multiply(turn).multiply(o.turn);
    place.set(0, 0, -HOLD_DISTANCE).applyQuaternion(camera.quaternion).add(camera.position);
    o.holder.worldToLocal(place);
    place.sub(offset.copy(outline.center).multiplyScalar(scale).applyQuaternion(facing));
    o.body.position.copy(place).multiplyScalar(e);
    o.body.scale.setScalar(o.body.scale.x + (scale - o.body.scale.x) * e);
    o.body.quaternion.slerp(facing, e);
  }

  return {
    /** 手に取っている物。無ければ null */
    get item() {
      return item;
    },
    take(o) {
      item = o;
      // 戻っている途中の物は、その姿から手元へ戻す
      if (o.grab) return;
      o.spin = 0;
      o.bounce = 0;
      o.mesh.scale.setScalar(1);
      o.grab = {
        k: 0,
        spun: { x: fold(o.mesh.rotation.x), y: fold(o.mesh.rotation.y) },
        outline: outlineOf(T, o.mesh),
        aspect: null, // scale を決めたときの画面の縦横比
        scale: 0,
        turn: new T.Quaternion(),
      };
      grabbed.add(o);
      showSigns(o, false);
    },
    putBack() {
      item = null;
    },
    /** 指が動いた分（px）だけ、見ている人から見て、なぞった向きに回す */
    turn(dx, dy) {
      if (!item) return;
      item.grab.turn
        .premultiply(drag.setFromAxisAngle(UP, dx * TURN_PER_PX))
        .premultiply(drag.setFromAxisAngle(RIGHT, dy * TURN_PER_PX));
    },
    update(dt) {
      const step = instant ? 1 : dt / PICK_SECONDS;
      for (const o of grabbed) {
        o.grab.k = Math.min(1, Math.max(0, o.grab.k + (o === item ? step : -step)));
        if (o.grab.k === 0) finish(o);
        else pose(o);
      }
    },
  };
}

/**
 * 何も無い所を押したときに、まわりを探す点（押した所からのずれ。px。近い順）。16 px まで届く。
 * 輪を 1 つだけにすると、画面で小さく見える物を輪が飛び越える
 */
export const TOUCH_AROUND = [
  [5, 6],
  [10, 10],
  [16, 20],
].flatMap(([radius, count]) =>
  Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2;
    return [radius * Math.cos(angle), radius * Math.sin(angle)];
  }),
);

/**
 * q を to へ割合 e だけ近づける。three の slerp と違い、近いほうの回り方を選び直さない（四元数の符号で決まる）。
 * 動いている向きから毎フレーム混ぜると、選び直したときに反対側へ跳ねる
 */
function turnToward(q, to, e) {
  const dot = q.dot(to);
  const angle = Math.acos(Math.max(-1, dot));
  // 近いほうの回り方なら slerp と同じ。ちょうど 1 周の差は sin が 0 になり、割れない
  if (dot >= 0 || Math.sin(angle) < 1e-3) return q.slerp(to, e);
  const a = Math.sin((1 - e) * angle) / Math.sin(angle);
  const b = Math.sin(e * angle) / Math.sin(angle);
  return q.set(q.x * a + to.x * b, q.y * a + to.y * b, q.z * a + to.z * b, q.w * a + to.w * b);
}

/** 部品の中身の写し。重ねた板の描く順や登場の透明度に左右されないよう、材質も写して元に戻す */
function copyOf(mesh) {
  const copy = mesh.clone();
  // 重ねた板の、奥行きだけを書く板（image-tracking.js の seal）は写さない
  const depthOnly = copy.children.filter((o) => o.material?.colorWrite === false);
  copy.remove(...depthOnly);
  copy.traverse((o) => {
    if (!o.isMesh) return;
    o.renderOrder = 0;
    o.material = o.material.clone();
    o.material.opacity = o.material.userData.baseOpacity ?? 1;
    o.material.depthWrite = true;
  });
  return copy;
}

/** a から b を見て、c が左にあれば正、右にあれば負 */
const sideOf = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

/** 点をすべて囲む、いちばん小さい多角形（左回り） */
function hullOf(points) {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (list) => {
    const line = [];
    for (const p of list) {
      while (line.length > 1 && sideOf(line.at(-2), line.at(-1), p) <= 0) line.pop();
      line.push(p);
    }
    return line.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

/** 点 p が多角形の外にあれば、いちばん近いふちの点を返す。線につぶれた形（真横から見た写真）は、いつもふちに寄せる */
function nearestIn(hull, p) {
  const edges = hull.map((a, i) => [a, hull[(i + 1) % hull.length]]);
  if (hull.length > 2 && edges.every(([a, b]) => sideOf(a, b, p) >= 0)) return p;
  let best = null;
  for (const [a, b] of edges) {
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const along = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy);
    const t = Math.min(1, Math.max(0, along));
    const at = { x: a.x + dx * t, y: a.y + dy * t };
    const far = Math.hypot(at.x - p.x, at.y - p.y);
    if (!best || far < best.far) best = { ...at, far };
  }
  return best;
}

/**
 * 画像トラッキングの部品を手に取る。かざす画像を見失っても見ていられるよう、部品の写しを、カメラを原点にした
 * 別の場面（いつも手前に描く）へ出し、手に取っている間は元の部品を隠す。
 * camera・anchor は image-tracking.js のもの、dock は案内を出す領域（画面の下の .hud）。
 * instant なら動かさずにすぐ切り替える
 */
export function createPartHand(T, { camera, anchor, dock, instant }) {
  const scene = new T.Scene();
  scene.add(new T.HemisphereLight(0xfff6e6, 0x2a3a5a, 2.2));
  const sun = new T.DirectionalLight(0xffffff, 1.6);
  sun.position.set(1, 3, 2);
  scene.add(sun);
  const view = new T.PerspectiveCamera();
  const hint = Object.assign(document.createElement('p'), {
    className: 'note hand-hint',
    textContent: 'なぞると回り、2 本の指で大きくなります。\nもう一度押すと戻ります。',
    hidden: true,
  });
  dock.prepend(hint);

  // 手に取っている部品か、戻っている途中の部品。無ければ null
  let held = null;
  let holding = false;
  let changedAt = Number.NEGATIVE_INFINITY;
  const UP = new T.Vector3(0, 1, 0);
  const RIGHT = new T.Vector3(1, 0, 0);
  const drag = new T.Quaternion();
  const offset = new T.Vector3();
  const matrix = new T.Matrix4();
  const magnify = new T.Matrix4();

  function finish() {
    scene.remove(held.copy);
    held.copy.traverse((o) => o.material?.dispose());
    held.part.place.body.visible = true;
    held = null;
  }

  /** 画像の上での、カメラから見た姿（center は形の中心）を from に入れる。見えていないときは前の値を残す */
  function readPlace() {
    const { part, from, outline } = held;
    if (!anchor.visible || !part.settled) return false;
    camera.updateMatrixWorld();
    const mesh = part.place.meshes[0];
    mesh.updateWorldMatrix(true, false);
    matrix.multiplyMatrices(camera.matrixWorldInverse, mesh.matrixWorld);
    matrix.decompose(from.center, from.turn, offset);
    from.scale = offset.x;
    from.center.add(
      offset.copy(outline.center).multiplyScalar(from.scale).applyQuaternion(from.turn),
    );
    return true;
  }

  /** 回り方は、画像の上か手元から動き出すときに近いほうに決め、着くまで保つ */
  function keepWay() {
    const { from, turn, way, k } = held;
    const { x, y, z, w } = from.turn;
    if (from.turn.dot(held.resting ? turn : way) < 0) from.turn.set(-x, -y, -z, -w);
    way.copy(from.turn);
    held.resting = k === 0 || k === 1;
  }

  /** 手元での大きさと位置。画面の縦横比や画角が変わったら決め直す */
  function readHand() {
    const e = camera.projectionMatrix.elements;
    const key = [e[0], e[5], e[8], e[9]].map((n) => n.toFixed(2)).join();
    if (held.key === key) return;
    held.key = key;
    held.hull = null;
    const width = (2 * HOLD_DISTANCE) / e[0];
    const height = (2 * HOLD_DISTANCE) / e[5];
    const { outline, to, part } = held;
    // エンジンの求めるカメラは、画面の中央を少し外れた所を向くことがある
    to.center.set((HOLD_DISTANCE * e[8]) / e[0], (HOLD_DISTANCE * e[9]) / e[5], -HOLD_DISTANCE);
    if (part.spec.type === 'image') {
      const photo = part.place.meshes[0].geometry.parameters;
      // 真横まで回すと、手前の端は目から HOLD_DISTANCE − 幅の半分 の所に来る。そこでの画面の高さに収める
      const edge = PHOTO_EDGE * height;
      to.scale = Math.min(
        (PHOTO_SIZE.width * width) / photo.width,
        (PHOTO_SIZE.height * height) / photo.height,
        (2 * edge * HOLD_DISTANCE) / (2 * HOLD_DISTANCE * photo.height + edge * photo.width),
      );
    } else {
      to.scale = fitScale(T, outline, new T.Quaternion(), HOLD_SIZE * Math.min(width, height));
    }
  }

  /**
   * 大きくした物が画面から消えない所へ寄せる。1 倍のときの画面の端が画面の端に来るか、
   * 物のふちが画面の中央に来る所まで（docs/specs/part-pick-up-zoom.md の決定 6）
   */
  function keepSeen({ zoom, x, y }) {
    if (zoom === 1) return { zoom, x: 0, y: 0 };
    readHand();
    const { outline, to, turn } = held;
    held.hull ??= hullOf(
      outline.points.map((point) => {
        offset.copy(point).multiplyScalar(to.scale).applyQuaternion(turn).add(to.center);
        const { x, y } = offset.applyMatrix4(camera.projectionMatrix);
        return { x, y };
      }),
    );
    // 画面の中央に来る所を、1 倍のときの画面の位置で決める。物のふちは、囲む四角ではなく輪郭で見る
    // （傾いた写真や円すいでは、四角の角には何も無い）
    const within = (n) => Math.min(1 - 1 / zoom, Math.max(1 / zoom - 1, n));
    const middle = nearestIn(held.hull, { x: within(-x / zoom), y: within(-y / zoom) });
    return { zoom, x: -zoom * middle.x, y: -zoom * middle.y };
  }

  function pose() {
    const { copy, from, to, turn, outline } = held;
    readHand();
    // 回したとき・画面の向きが変わったときは、物の見える形も変わる（点が多いので、1 コマに 1 回だけ求める）
    if (!held.hull) held.lens = keepSeen(held.lens);
    keepWay();
    const e = smooth(held.k);
    const scale = from.scale + (to.scale - from.scale) * e;
    copy.scale.setScalar(scale);
    turnToward(copy.quaternion.copy(from.turn), turn, e);
    offset.copy(outline.center).multiplyScalar(scale).applyQuaternion(copy.quaternion);
    copy.position.copy(from.center).lerp(to.center, e).sub(offset);
  }

  function show(isHeld) {
    holding = isHeld;
    changedAt = performance.now();
    hint.hidden = !isHeld;
    document.body.classList.toggle('hand-held', isHeld);
  }

  function putBack() {
    if (holding) show(false);
  }

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !e.repeat && !e.defaultPrevented) putBack();
  });

  return {
    /** 手に取っているか */
    isHolding: () => holding,
    /** 手に取れる部品か（説明のある物は、押すと説明が出る） */
    canTake: ({ spec, settled, place }) =>
      (spec.type === 'shape' || spec.type === 'image') &&
      !spec.info &&
      settled &&
      place.meshes.length > 0,
    take(part) {
      // 前の物が戻っている途中なら、すぐ元に戻す
      if (held) finish();
      const copy = copyOf(part.place.meshes[0]);
      held = {
        part,
        copy,
        k: 0,
        key: '',
        outline: outlineOf(T, copy),
        turn: new T.Quaternion(),
        way: new T.Quaternion(), // 前のフレームの from.turn
        resting: true, // 前のフレームで、画像の上か手元に着いていたか
        from: { center: new T.Vector3(), turn: new T.Quaternion(), scale: 1 },
        to: { center: new T.Vector3(), scale: 1 },
        hull: null, // 1 倍のときに、画面に見える形の輪郭
        lens: { zoom: 1, x: 0, y: 0 }, // 大きくした倍率と、画面の中でのずれ（端までが 1）
      };
      readPlace();
      pose();
      part.place.body.visible = false;
      scene.add(copy);
      show(true);
    },
    putBack,
    /** 画面を押したときに、ほかの何より先に呼ぶ。この押しを使った（ほかの動きをしない）なら true */
    press() {
      if (performance.now() - changedAt < DOUBLE_TAP_MS) return true;
      if (!holding) return false;
      putBack();
      return true;
    },
    /** 指が動いた分（px）だけ、なぞった向きに回す */
    turn(dx, dy) {
      if (!holding) return;
      // 大きくしたときも、表面が指と同じくらいの速さで動くようにする
      const perPx = TURN_PER_PX / held.lens.zoom;
      held.turn
        .premultiply(drag.setFromAxisAngle(UP, dx * perPx))
        .premultiply(drag.setFromAxisAngle(RIGHT, dy * perPx));
      held.hull = null;
    },
    /** いまの大きさと位置。戻し終えていれば無し */
    lens: () => held?.lens,
    /**
     * lens（省くといま）の大きさを scale 倍し、そのとき画面の from に見えていた所を to へ動かす
     * （中央が 0、端が ±1、上が +）
     */
    zoom(scale, from, to = from, lens = held?.lens) {
      if (!holding) return;
      const zoom = Math.min(MAX_ZOOM, Math.max(1, lens.zoom * scale));
      const ratio = zoom / lens.zoom;
      held.lens = keepSeen({
        zoom,
        x: to.x - ratio * (from.x - lens.x),
        y: to.y - ratio * (from.y - lens.y),
      });
    },
    /** 毎フレーム、部品と画像の置き場所を動かした後に呼ぶ */
    update(dt) {
      if (!held) return;
      const step = instant ? 1 : dt / PICK_SECONDS;
      held.k = Math.min(1, Math.max(0, held.k + (holding ? step : -step)));
      const inPlace = readPlace();
      // 戻る先が見えていなければ、途中を見せずに消す
      if (!holding && (held.k === 0 || !inPlace)) finish();
      else pose();
    },
    /** 場面を描いた後に呼び、手に取った物を手前に重ねる */
    render(renderer) {
      if (!held) return;
      // 物を近づけたり大きくしたりすると、回したときに端が目の後ろへ抜けるので、映した後の絵を大きくする
      const e = smooth(held.k);
      const { x, y } = held.lens;
      const zoom = 1 + (held.lens.zoom - 1) * e;
      magnify.set(zoom, 0, 0, x * e, 0, zoom, 0, y * e, 0, 0, 1, 0, 0, 0, 0, 1);
      view.projectionMatrix.multiplyMatrices(magnify, camera.projectionMatrix);
      view.projectionMatrixInverse.copy(view.projectionMatrix).invert();
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(scene, view);
      renderer.autoClear = true;
    },
    /** 手元の場面（テストと、描く順の確認に使う） */
    scene,
  };
}
