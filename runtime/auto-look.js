// しばらく触らないと、景色がゆっくり回って周りを見せる（docs/specs/ar360-auto-look.md）
const WAIT = 6;
const EASE = 2;
const SPEED = (6 * Math.PI) / 180;
/** 見上げた・見下ろした向きが 1 秒でここまで減る（回りながら水平に戻る） */
const LEVEL = 0.8;
/** 押したままの指をあきらめるまでの秒数。離した知らせが届かない端末で、二度と回らなくならないようにする */
const HOLD_MAX = 30;
/** 回り続けている間、onEvery を呼ぶ間隔の秒数（docs/specs/scene-tour-auto.md） */
const EVERY = 20;

/** 触ったとみなす操作。macOS の Safari は、トラックパッドのピンチをホイールではなく gesture イベントで送る */
const TOUCHES = [
  'pointerdown',
  'pointermove',
  'pointerup',
  'pointercancel',
  'lostpointercapture',
  'wheel',
  'keydown',
  'keyup',
  'gesturestart',
  'gesturechange',
  'gestureend',
];

/**
 * target（window）への操作を見て、触られたら数え直す。
 * 返したもの: step(dt, view, busy)（毎コマ呼ぶ。view = { yaw, pitch } から次の向きを返す。
 * busy の間と、指・マウスのボタンを押したままの間は回らず、終わってから数え直す）。
 * onEvery は、回り始めてから 20 秒ごとに呼ぶ
 */
export function createAutoLook(target, onEvery = () => {}) {
  let idle = 0;
  let turned = 0; // 回り始めてから（onEvery を呼んだら、そこから）の秒数
  let held = 0; // 最後の操作からの秒数
  const pressed = new Map(); // pointerId → pointerType
  function touch(e) {
    idle = 0;
    held = 0;
    if (!e.type.includes('pointer')) return;
    // 最初の指なら、ほかに触れている指は無い（離した知らせが届かなかった指を残さない）。isPrimary は指・マウス・ペンごとに付く
    if (e.type === 'pointerdown' && e.isPrimary) {
      for (const [id, kind] of pressed) if (kind === e.pointerType) pressed.delete(id);
    }
    // あきらめた後に動かした指も、押したままなら数え直す
    const down = e.type === 'pointerdown' || (e.type === 'pointermove' && e.buttons > 0);
    if (down) pressed.set(e.pointerId, e.pointerType);
    else pressed.delete(e.pointerId);
  }
  // 画面のボタン・カードの操作も拾えるよう、途中で止められる前に受け取る
  for (const type of TOUCHES)
    target.addEventListener(type, touch, { capture: true, passive: true });
  return {
    step(dt, view, busy) {
      held += dt;
      if (held > HOLD_MAX) pressed.clear();
      idle = busy || pressed.size > 0 ? 0 : idle + dt;
      if (idle <= WAIT) {
        turned = 0;
        return view;
      }
      turned += dt;
      if (turned >= EVERY) {
        turned -= EVERY;
        onEvery();
      }
      const k = Math.min(1, (idle - WAIT) / EASE);
      return { yaw: view.yaw + SPEED * k * dt, pitch: view.pitch * LEVEL ** (k * dt) };
    },
  };
}
