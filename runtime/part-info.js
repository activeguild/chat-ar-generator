// 画像トラッキングで、置いた物を押すと画面の下に出る説明（docs/specs/part-tap-info.md）。
// 「＋」の印は物の子にせず anchor に置く（編集画面の選択の枠と、押した物の判定に入れないため）。

/** 物が見えていて、まだ 1 度も開いていない間に出す案内 */
export const INFO_HINT = '「＋」の付いた物を押すと、説明が出ます';

/** 印の大きさ（画像の幅に対する割合）と、画面での下限・上限（px） */
const MARK_SIZE = 0.1;
const MARK_PX = [26, 52];
/** 形の印を中心から右上へずらす幅（形の大きさに対する割合） */
const SHAPE_OFFSET = 0.35;
/** 続けて 2 回押したときの 2 回目を受けない長さ（ミリ秒） */
const DOUBLE_TAP_MS = 400;

const clamp = (value, [min, max]) => Math.min(max, Math.max(min, value));

function element(tag, props) {
  return Object.assign(document.createElement(tag), props);
}

function markTexture(THREE) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  // どんな色の物・映像の上でも見えるよう、白い丸を紺で縁取る
  g.beginPath();
  g.arc(64, 64, 56, 0, Math.PI * 2);
  g.fillStyle = '#FBF7EF';
  g.fill();
  g.lineWidth = 8;
  g.strokeStyle = '#14213D';
  g.stroke();
  g.fillStyle = '#14213D';
  g.fillRect(34, 57, 60, 14);
  g.fillRect(57, 34, 14, 60);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * dock は説明と案内を出す領域（画面の下の .hud）、viewport は画面の大きさ（CSS の px）を返す関数。
 * 部品（part）は image-tracking.js のもので、settled（登場し終えたか）と place（holder・body・height）を読む
 */
export function createPartInfo(THREE, { camera, anchor, dock, viewport, reduceMotion, showHint }) {
  const items = [];
  let texture = null;
  let hint = null;
  let card = null;
  let openedAt = null;
  let closedAt = Number.NEGATIVE_INFINITY;
  let used = false;
  const at = new THREE.Vector3();
  const seen = new THREE.Vector3();
  const scale = new THREE.Vector3();

  function buildDom() {
    hint = element('p', { className: 'note part-info-hint', textContent: INFO_HINT, hidden: true });
    card = element('div', { className: 'part-info', hidden: true });
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-labelledby', 'part-info-title');
    const heading = element('h2', { id: 'part-info-title' });
    const body = element('div', { className: 'part-info-body' });
    const button = element('button', { type: 'button', textContent: '閉じる' });
    button.addEventListener('click', () => {
      close();
    });
    card.append(body, button);
    body.append(heading);
    dock.prepend(card, hint);
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') hide();
    });
  }

  function hide() {
    if (openedAt === null) return;
    openedAt = null;
    closedAt = performance.now();
    card.hidden = true;
    document.body.classList.remove('info-open');
  }

  /** 開いていれば閉じて true を返す。出た直後は、続けて押した 2 回目とみなして閉じない（true は返す） */
  function close() {
    if (openedAt === null) return false;
    if (performance.now() - openedAt >= DOUBLE_TAP_MS) hide();
    return true;
  }

  function open(part) {
    const { heading, text } = part.spec.info;
    card.querySelector('h2').textContent = heading;
    card.querySelector('p')?.remove();
    const body = card.querySelector('.part-info-body');
    if (text !== '') body.append(element('p', { textContent: text }));
    card.hidden = false;
    body.scrollTop = 0;
    openedAt = performance.now();
    used = true;
    hint.hidden = true;
    document.body.classList.add('info-open');
    card.querySelector('button').focus({ preventScroll: true });
  }

  function add(part, solid) {
    if (items.length === 0) {
      texture = markTexture(THREE);
      buildDom();
    }
    const mark = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: texture,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    // ほかの部品に隠れないよう、最後に重ねて描く
    mark.renderOrder = 100;
    mark.visible = false;
    anchor.add(mark);
    items.push({ part, solid, mark, x: 0, y: 0, radius: 0 });
  }

  /** 印の置き場所と大きさを、物とカメラに合わせる。画面での位置（px）も控える（押した所との比較に使う） */
  function placeMark(item, time) {
    const { part, solid, mark } = item;
    const { body, height } = part.place;
    mark.visible = false;
    // 画像などは読み込むまで高さが決まらない
    if (!part.settled || height === undefined) return;
    at.set(solid ? 0 : 0.5, solid ? 0 : height / 2, 0);
    body.localToWorld(at);
    seen.copy(at).applyMatrix4(camera.matrixWorldInverse);
    if (seen.z >= 0) return;
    const view = viewport();
    const pxPerMeter = ((camera.projectionMatrix.elements[5] / -seen.z) * view.height) / 2;
    const unit = anchor.getWorldScale(scale).x * pxPerMeter;
    const pulse = reduceMotion ? 1 : 0.94 + 0.06 * Math.sin(time * 3);
    const px = clamp(MARK_SIZE * unit, MARK_PX) * pulse;
    // 見る向きが変わっても右上に出るよう、画面の上でずらす
    const offset = solid ? SHAPE_OFFSET * body.getWorldScale(scale).x * pxPerMeter : 0;
    mark.center.setScalar(0.5 - offset / px);
    mark.scale.setScalar(px / unit);
    seen.copy(at).project(camera);
    item.x = ((seen.x + 1) / 2) * view.width + offset;
    item.y = ((1 - seen.y) / 2) * view.height - offset;
    item.radius = px / 2;
    mark.position.copy(anchor.worldToLocal(at));
    mark.visible = true;
  }

  return {
    add,
    open,
    close,
    /** 閉じた直後か。続けて押した 2 回目で、別の物が開いたり演出が出たりしないようにする */
    settling: () => performance.now() - closedAt < DOUBLE_TAP_MS,
    /** 押した所に当てる、説明のある物の中身 */
    targets: () => items.map((item) => item.part.place.body),
    /** 当たった物（three.js の物）が入っている、説明のある物。無ければ null */
    partOf(object) {
      for (let o = object; o; o = o.parent) {
        const found = items.find((item) => item.part.place.body === o);
        if (found) return found.part;
      }
      return null;
    },
    /** 画面の (x, y) に印がある物。margin は印のまわりで当たりとみなす幅（px）。重なったら近いほう */
    markAt(x, y, margin) {
      let nearest = null;
      let best = Number.POSITIVE_INFINITY;
      for (const item of items) {
        const distance = Math.hypot(item.x - x, item.y - y);
        if (!item.mark.visible || distance > item.radius + margin || distance >= best) continue;
        nearest = item.part;
        best = distance;
      }
      return nearest;
    },
    /** 毎フレーム（描く前）に呼ぶ。time は秒 */
    update(time) {
      if (items.length === 0) return;
      camera.updateMatrixWorld();
      anchor.updateMatrixWorld();
      for (const item of items) placeMark(item, time);
      hint.hidden =
        !showHint || used || !anchor.visible || !items.some((item) => item.mark.visible);
    },
  };
}
