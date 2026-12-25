// 体験を始めた直後に、スマホを動かして見回せることを伝える案内（docs/specs/ar360-look-hint.md）
const DEG = Math.PI / 180;
const ENOUGH = 45 * DEG;
const SECONDS = 12;
/** 水平に見た長さがこれより短い（真上・真下から 30 度以内を向いている）と、方角が少しの揺れで大きく変わるので数えない */
const LEVEL = 0.5;

/** 画面の中央の、照準と正面の物のために空けておく高さの半分（px） */
const CENTER = 32;
/** 段の中の部品の間（ar360.css の .hud の gap） */
const GAP = 8;

const ICON =
  '<svg viewBox="0 0 56 44" width="48" height="38" aria-hidden="true"><path d="M8 16l-5 6 5 6M48 16l5 6-5 6"/><g><rect x="19" y="6" width="18" height="32" rx="4"/><path d="M26 33h4"/></g></svg>';

/**
 * slot は案内を出す空の要素（下の段 .hud-bottom の中にある）、phrases は途中で折り返さない文のまとまり。
 * slot が無ければ何も出さない（置いた先で、前に書き出した index.html と新しいプログラムが組み合わさることがある）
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
    if (slot) slot.textContent = '';
    window.removeEventListener('resize', place);
    resized?.disconnect();
  }

  // 背の低い画面で下の段が高いと中央にかかるので、上の段のほうが中央から離れるなら、その終わりへ移す。
  // 動かすたびに絵の動きと読み上げがやり直しになるので、動かさずに両方の位置を求め、替わるときだけ動かす
  function place() {
    const middle = window.innerHeight / 2;
    const above = document.querySelector('.hud-top');
    const below = document.querySelector('.hud-bottom');
    const at = slot.getBoundingClientRect();
    const needs = at.height + GAP;
    const top = slot.parentElement === below ? at.top : below.getBoundingClientRect().top - needs;
    const bottom =
      slot.parentElement === above ? at.bottom : above.getBoundingClientRect().bottom + needs;
    const overBelow = middle + CENTER - top;
    const overAbove = bottom - (middle - CENTER);
    const row = overBelow <= 0 || overAbove > overBelow ? below : above;
    if (row === slot.parentElement) return;
    if (row === below) below.prepend(slot);
    else above.append(slot);
  }
  // 段の中の案内の文などは、後から出たり伸びたりする
  const resized = window.ResizeObserver ? new ResizeObserver(place) : null;

  return {
    show() {
      if (state !== 'waiting' || !slot) return;
      state = 'shown';
      // 「＋」の説明の案内（part-info.js）が、段の先頭に入っている
      document.querySelector('.hud-bottom').prepend(slot);
      slot.innerHTML = `<div>${ICON}<p></p></div>`;
      slot.querySelector('p').append(
        ...phrases.map((phrase) => {
          const span = document.createElement('span');
          span.textContent = phrase;
          return span;
        }),
      );
      place();
      window.addEventListener('resize', place);
      for (const row of document.querySelectorAll('.hud-top, .hud-bottom')) resized?.observe(row);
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
