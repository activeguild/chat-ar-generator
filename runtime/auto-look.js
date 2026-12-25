// しばらく触らないと、景色がゆっくり回って周りを見せる（docs/specs/ar360-auto-look.md）
const WAIT = 6;
const EASE = 2;
const SPEED = (6 * Math.PI) / 180;
/** 見上げた・見下ろした向きが 1 秒でここまで減る（回りながら水平に戻る） */
const LEVEL = 0.8;

/**
 * 返したもの: touch()（触られた。数え直す）、
 * step(dt, view, busy)（毎コマ呼ぶ。view = { yaw, pitch } から次の向きを返す。busy の間は回らず、終わってから数え直す）
 */
export function createAutoLook() {
  let idle = 0;
  return {
    touch() {
      idle = 0;
    },
    step(dt, view, busy) {
      idle = busy ? 0 : idle + dt;
      if (idle <= WAIT) return view;
      const k = Math.min(1, (idle - WAIT) / EASE);
      return { yaw: view.yaw + SPEED * k * dt, pitch: view.pitch * LEVEL ** (k * dt) };
    },
  };
}
