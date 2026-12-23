// 押した物を手に取って見る（docs/specs/ar360-pick-up.md）。物をカメラの前に引き寄せ、なぞった向きに回す。
// 物は場面の中の置き場所（holder）に付いたまま、中の body の位置・大きさ・向きだけを変える。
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

/** 手に取っている間の案内 */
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
