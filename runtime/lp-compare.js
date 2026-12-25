/** 指が横に動き出したとみなす距離（px）。これより短い間は、縦のスクロールかもしれないので動かさない */
const SLOP = 4;
/** ここまで横になぞったら、縦のスクロールの出だしのぶれではない（px） */
const CLEAR = 24;
/** キーで動かす幅（%） */
const KEY_STEPS = {
  ArrowLeft: -5,
  ArrowDown: -5,
  ArrowRight: 5,
  ArrowUp: 5,
  Home: -100,
  End: 100,
};

/**
 * LP の「見比べる写真」の境目を動かす（docs/specs/lp-compare.md）。360 度・画像トラッキングのどちらの生成ページも、
 * 編集画面のプレビューも呼ぶ
 */
export function startLpCompare() {
  for (const frame of document.querySelectorAll('.lp-compare-frame')) {
    const range = frame.querySelector('input');
    let at = Number(range.value);
    const show = (percent) => {
      at = percent;
      frame.style.setProperty('--at', `${percent}%`);
      range.setAttribute('aria-valuetext', `左の写真が ${Math.round(percent)}% 見えています`);
    };
    const move = (to) => {
      const percent = Math.min(100, Math.max(0, to));
      range.value = `${percent}`;
      show(percent);
    };
    // Safari のスライダーは、つまみからなぞらないと動かないので、枠のほうで受ける
    const moveTo = (x) => {
      const { left, width } = frame.getBoundingClientRect();
      move(((x - left) / width) * 100);
    };
    let pressed = null;
    frame.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      const mouse = e.pointerType === 'mouse';
      pressed = { id: e.pointerId, x: e.clientX, y: e.clientY, from: at, moving: mouse, tap: true };
      // 枠の外へはみ出しても、離すまで付いてくるようにする
      frame.setPointerCapture(e.pointerId);
      if (mouse) moveTo(e.clientX);
    });
    frame.addEventListener('pointermove', (e) => {
      if (pressed?.id !== e.pointerId) return;
      const dx = Math.abs(e.clientX - pressed.x);
      const dy = Math.abs(e.clientY - pressed.y);
      if (dx >= SLOP || dy >= SLOP) pressed.tap = false;
      // 出だしが縦にぶれただけのこともあるので、横の動きが勝つのを待つ
      if (dx >= SLOP && dx > dy) pressed.moving = true;
      if (pressed.moving) moveTo(e.clientX);
      if (dx >= CLEAR && dx > dy) pressed.clear = true;
    });
    frame.addEventListener('pointerup', (e) => {
      if (pressed?.id !== e.pointerId) return;
      if (pressed.tap) moveTo(e.clientX);
      pressed = null;
    });
    // ブラウザが縦のスクロールに使った。出だしが横にぶれて動いた分は、押す前に戻す。
    // 拡大や通知でも届くので、はっきり横になぞった後なら残す
    frame.addEventListener('pointercancel', (e) => {
      if (pressed?.id !== e.pointerId) return;
      if (pressed.moving && !pressed.clear) move(pressed.from);
      pressed = null;
    });
    // なぞった後のスライダーの値は整数に丸まる。ブラウザに任せると、値が変わらないときに端まで動かない
    range.addEventListener('keydown', (e) => {
      const step = KEY_STEPS[e.key];
      if (step === undefined || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      move(at + step);
    });
    range.addEventListener('input', () => show(Number(range.value)));
  }
}
