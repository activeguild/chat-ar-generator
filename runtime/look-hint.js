// 体験を始めた直後に、スマホを動かして見回せることを伝える案内（docs/specs/ar360-look-hint.md）
const DEG = Math.PI / 180;
const ENOUGH = 45 * DEG;
const SECONDS = 12;
/** 水平に見た長さがこれより短い（真上・真下から 30 度以内を向いている）と、方角が少しの揺れで大きく変わるので数えない */
const LEVEL = 0.5;

const ICON =
  '<svg viewBox="0 0 56 44" width="48" height="38" aria-hidden="true"><path d="M8 16l-5 6 5 6M48 16l5 6-5 6"/><g><rect x="19" y="6" width="18" height="32" rx="4"/><path d="M26 33h4"/></g></svg>';

/**
 * slot は案内を出す空の要素、phrases は途中で折り返さない文のまとまり。
 * 返したもの: show()（出す。2 回目からは何もしない）、end()（消す。まだ出していなければ、この後も出さない）、
 * update(dt, forward)（毎コマ呼ぶ。forward は見ている向きの長さ 1 のベクトル）
 */
export function createLookHint(slot, phrases) {
  let state = 'waiting'; // 'waiting' | 'shown' | 'ended'
  let time = 0;
  let last = null;
  // 始めの向きから右へ回った角度と、その最小・最大。ひと回りしても戻らないよう、前のコマとの差を足していく
  let turned = 0;
  let left = 0;
  let right = 0;

  function end() {
    state = 'ended';
    slot.textContent = '';
  }

  return {
    show() {
      if (state !== 'waiting') return;
      state = 'shown';
      slot.innerHTML = `<div>${ICON}<p></p></div>`;
      slot.querySelector('p').append(
        ...phrases.map((phrase) => {
          const span = document.createElement('span');
          span.textContent = phrase;
          return span;
        }),
      );
    },
    end,
    update(dt, { x, z }) {
      if (state !== 'shown') return;
      time += dt;
      if (Math.hypot(x, z) >= LEVEL) {
        const yaw = Math.atan2(x, -z);
        const step = last === null ? 0 : yaw - last;
        turned += Math.atan2(Math.sin(step), Math.cos(step));
        last = yaw;
        left = Math.min(left, turned);
        right = Math.max(right, turned);
      }
      if (right - left >= ENOUGH || time >= SECONDS) end();
    },
  };
}
