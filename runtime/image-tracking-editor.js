// 画像トラッキングの「3D の編集」の中央の 3D ビューで、部品を選んで動かす操作（R15）。生成ページには入れない。
// image-tracking.js のプレビュー（机に置いたかざす画像）が、編集画面のときだけ読み込む。
// チャット画面とは postMessage でやりとりする:
//   受け取る: { source: 'image-tracking-editor-host', type: 'state', selected, mode }
//   送る:     { source: 'image-tracking-editor', type: 'ready' | 'select' | 'transform' | 'mode' | 'orbit' | 'drawn', ... }
// 位置はかざす画像の中心が原点で、画像の幅を 1 とする（x は右・y は上・z は画像の面から手前）。
import { TransformControls } from './TransformControls.js';

const DEG = Math.PI / 180;
const LIMITS = { x: [-1.5, 1.5], y: [-1.5, 1.5], z: [0, 1], size: [0.05, 2], tilt: [0, 90] };
const clamp = (value, [min, max]) => Math.min(max, Math.max(min, value));

// srcdoc のページは開いたチャット画面のオリジンを引き継ぐ（window.origin）。そこにだけ送る
let revision = 0;
function tell(message) {
  window.parent.postMessage(
    { source: 'image-tracking-editor', revision, ...message },
    window.origin,
  );
}

export function startPartsEditor({ THREE, editor, scene, camera, canvas, anchor, parts }) {
  revision = editor.revision;
  let selected = editor.selected ?? null;
  let mode = editor.gizmo ?? 'translate';

  const gizmo = new TransformControls(camera, canvas);
  gizmo.setSize(0.8);
  scene.add(gizmo.getHelper());

  // 選んだ部品の枠。部品の中身（カードの画像など）は後から読み込まれるので、毎フレーム測り直す
  const box = new THREE.BoxHelper(undefined, 0xf2a541);
  box.visible = false;
  // 枠は部品にぴったり重なるので、奥行きで隠れないよう最後に重ねて描く
  box.material.depthTest = false;
  box.renderOrder = 999;
  scene.add(box);

  // 「再生」の間は、回る部品の位置を毎フレームの処理が置き直す。掴むと回っている途中の位置が設定に入るので動かさない
  const playing = editor.still === false;
  /** 画像にぴったり重ねる動画・ナレーション（声だけ）は置き場所を使わないので動かさない */
  const movable = (part) =>
    !(part.spec.type === 'video' && part.spec.fitImage) &&
    part.spec.type !== 'narration' &&
    !(playing && part.spec.orbit);

  function attach() {
    const part = selected === null ? undefined : parts[selected];
    // ナレーションは 3D ビューに出ないので、囲む枠も出さない
    box.visible = part !== undefined && part.spec.type !== 'narration';
    if (part === undefined || !movable(part)) {
      gizmo.detach();
      return;
    }
    gizmo.setMode(mode);
    gizmo.setSpace('local');
    // 傾きは画像の横の辺（x 軸）まわりだけ
    gizmo.showX = true;
    gizmo.showY = mode !== 'rotate';
    gizmo.showZ = mode !== 'rotate';
    const target = {
      translate: part.place.holder,
      rotate: part.place.tilt,
      scale: part.place.body,
    };
    gizmo.attach(target[mode]);
  }

  function select(index) {
    if (index === selected) return;
    selected = index;
    attach();
    tell({ type: 'select', index });
  }

  function sendTransform(index) {
    const part = parts[index];
    if (part === undefined) return;
    const { holder, tilt, body } = part.place;
    tell({
      type: 'transform',
      index,
      x: holder.position.x,
      y: holder.position.y,
      // holder の z は登場の動き（飛び出す）の途中の高さで毎フレーム置き直されるので、設定の値を送る
      z: part.spec.z,
      size: body.scale.x,
      tilt: tilt.rotation.x / DEG,
    });
  }

  // ギズモで動かしている間: 設定の範囲で止め、大きさは 3 軸をそろえる。
  // 浮かせる高さは毎フレームの登場の処理が spec.z から置き直すので、spec にも入れる
  let scaleBefore = 1;
  let tiltBefore = 0;
  // 登場の動きの途中は holder の高さが途中の値なので、掴んだときの設定の Z に、掴んでから動かした分を足す
  let zBefore = { spec: 0, holder: 0 };
  gizmo.addEventListener('mouseDown', () => {
    const part = parts[selected];
    scaleBefore = part ? part.place.body.scale.x : 1;
    tiltBefore = part ? part.place.tilt.rotation.x : 0;
    zBefore = part
      ? { spec: part.spec.z, holder: part.place.holder.position.z }
      : { spec: 0, holder: 0 };
  });
  gizmo.addEventListener('objectChange', () => {
    const part = parts[selected];
    if (part === undefined) return;
    const { holder, tilt, body } = part.place;
    if (mode === 'translate') {
      holder.position.x = clamp(holder.position.x, LIMITS.x);
      holder.position.y = clamp(holder.position.y, LIMITS.y);
      // 浮かせる高さは Z を含む軸を掴んでいるときだけ変える（holder の高さは毎フレームの登場の処理が spec.z から置き直す）
      if (gizmo.axis?.includes('Z')) {
        part.spec.z = clamp(zBefore.spec + (holder.position.z - zBefore.holder), LIMITS.z);
        // 範囲で止めた分を holder にも返す（まだ出ていない部品は毎フレームの処理が置き直さない）
        holder.position.z = zBefore.holder + (part.spec.z - zBefore.spec);
      }
    } else if (mode === 'rotate') {
      // 回した向きから角度を読み直すと、180 度を超えたところで折り返して 0 や途中の値に飛ぶ。
      // ギズモが掴んでからの角度（rotationAngle。x 軸まわり）を掴んだときの傾きに足して止める
      const deg = (tiltBefore + gizmo.rotationAngle) / DEG;
      tilt.rotation.set(clamp(deg, LIMITS.tilt) * DEG, 0, 0);
    } else {
      const s = body.scale;
      const changed = [s.x, s.y, s.z].reduce((a, b) =>
        Math.abs(b - scaleBefore) > Math.abs(a - scaleBefore) ? b : a,
      );
      s.setScalar(clamp(changed, LIMITS.size));
    }
  });
  gizmo.addEventListener('mouseUp', () => {
    if (selected !== null) sendTransform(selected);
  });

  // 部品を押して選ぶ。そのままドラッグすると画像の面と平行に滑らせる。何も無いところを押して離すと選択を外す
  const pointer = new THREE.Vector2();
  const ray = new THREE.Raycaster();
  let press = null;
  function rayAt(e) {
    const rect = canvas.getBoundingClientRect();
    pointer.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    ray.setFromCamera(pointer, camera);
  }
  // 画像にぴったり重ねる動画は画像と同じ面にあり、寝かせた部品とは距離がほぼ同じになる（どちらが先かは誤差で決まる）。
  // 動画に当たった所とほぼ同じ距離に動かせる部品があればそれを選ぶ。それより奥（画像の下に沈んだ立体など）は選ばない
  const SAME_PLANE = 1e-3;
  /** 当たった物の部品の番号。見えていない物（出る前の部品・隠れた吹き出し）は null */
  function hitPart(object, holders) {
    for (let o = object; o; o = o.parent) {
      if (!o.visible) return null;
      const index = holders.indexOf(o);
      if (index !== -1) return index;
    }
    return null;
  }
  function partAt(e) {
    rayAt(e);
    const holders = parts.map((p) => p.place.holder);
    let video = null;
    for (const hit of ray.intersectObjects(holders, true)) {
      const index = hitPart(hit.object, holders);
      if (index === null) continue;
      if (video !== null && hit.distance - video.distance > SAME_PLANE) break;
      if (movable(parts[index])) return index;
      video ??= { index, distance: hit.distance };
    }
    return video?.index ?? null;
  }

  function pointerdown(e) {
    // ギズモの矢印・輪を掴んでいるときは TransformControls に任せる。
    // タッチ・ペンはホバーが無く、軸はまだ決まっていないので、ここで押した位置を当てて決める
    // （TransformControls の pointerdown はこの後に届く）
    if (e.pointerType !== 'mouse') {
      rayAt(e);
      gizmo.pointerHover({ x: pointer.x, y: pointer.y, button: e.button });
    }
    if (gizmo.axis !== null) return true;
    const index = partAt(e);
    press = { x: e.clientX, y: e.clientY, index, moved: false };
    if (index === null) return false;
    select(index);
    const part = parts[index];
    // 画像にぴったり重ねる動画は画像全体を覆うので、選んだうえで回り込みに渡す（画像の上からも回れるように）
    if (!movable(part)) return false;
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(anchor.quaternion);
    const at = part.place.holder.getWorldPosition(new THREE.Vector3());
    press.plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, at);
    canvas.setPointerCapture(e.pointerId);
    return true;
  }
  canvas.addEventListener('pointermove', (e) => {
    if (press?.plane === undefined) return;
    if (!press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 4) return;
    press.moved = true;
    rayAt(e);
    const point = new THREE.Vector3();
    if (ray.ray.intersectPlane(press.plane, point) === null) return;
    anchor.worldToLocal(point);
    const holder = parts[press.index].place.holder;
    holder.position.x = clamp(point.x, LIMITS.x);
    holder.position.y = clamp(point.y, LIMITS.y);
  });
  window.addEventListener('pointerup', (e) => {
    if (press === null) return;
    const { index, moved, x, y } = press;
    press = null;
    if (index !== null && moved) sendTransform(index);
    // 回り込みのドラッグでは外さない
    if (index === null && Math.hypot(e.clientX - x, e.clientY - y) < 4) select(null);
  });

  // W・E・R で移動・傾き・大きさを切り替える（360 度の編集画面と同じ）
  const KEYS = { w: 'translate', e: 'rotate', r: 'scale' };
  window.addEventListener('keydown', (e) => {
    const next = KEYS[e.key.toLowerCase()];
    if (next === undefined || e.metaKey || e.ctrlKey || e.altKey) return;
    mode = next;
    attach();
    tell({ type: 'mode', mode });
  });

  window.addEventListener('message', (event) => {
    if (event.source !== window.parent || event.origin !== window.origin) return;
    const data = event.data;
    if (data?.source !== 'image-tracking-editor-host' || data.type !== 'state') return;
    selected = data.selected;
    mode = data.mode;
    attach();
  });

  attach();
  tell({ type: 'ready' });

  let drawn = false;

  return {
    pointerdown,
    update() {
      const part = selected === null ? undefined : parts[selected];
      if (part !== undefined) box.setFromObject(part.place.holder);
    },
    orbit(view) {
      tell({ type: 'orbit', ...view });
    },
    /** 画像を読み終えて描いた。直す前のページと入れ替える合図（docs/specs/editor-steady-view.md） */
    drawn() {
      if (drawn) return;
      drawn = true;
      tell({ type: 'drawn' });
    },
  };
}
