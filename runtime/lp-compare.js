/** 指が横に動き出したとみなす距離（px）。これより短い間は、縦のスクロールかもしれないので動かさない */
const SLOP = 4;

/**
 * LP の「見比べる写真」の境目を動かす（docs/specs/lp-compare.md）。360 度・画像トラッキングのどちらの生成ページも、
 * 編集画面のプレビューも呼ぶ
 */
export function startLpCompare() {
  for (const frame of document.querySelectorAll('.lp-compare-frame')) {
    const range = frame.querySelector('input');
    const show = (percent) => {
      frame.style.setProperty('--at', `${percent}%`);
      range.setAttribute('aria-valuetext', `左の写真が ${Math.round(percent)}% 見えています`);
    };
    // Safari のスライダーは、つまみからなぞらないと動かないので、枠のほうで受ける
    const moveTo = (x) => {
      const { left, width } = frame.getBoundingClientRect();
      const percent = Math.min(100, Math.max(0, ((x - left) / width) * 100));
      range.value = `${percent}`;
      show(percent);
    };
    let pressed = null;
    frame.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      pressed = { id: e.pointerId, x: e.clientX, y: e.clientY, moving: e.pointerType === 'mouse' };
      // 枠の外へはみ出しても、離すまで付いてくるようにする
      frame.setPointerCapture(e.pointerId);
      if (pressed.moving) moveTo(e.clientX);
    });
    frame.addEventListener('pointermove', (e) => {
      if (pressed?.id !== e.pointerId) return;
      const dx = Math.abs(e.clientX - pressed.x);
      const dy = Math.abs(e.clientY - pressed.y);
      if (!pressed.moving && dx >= SLOP && dx > dy) pressed.moving = true;
      if (pressed.moving) moveTo(e.clientX);
      // 縦に動かしたら、離しても押したことにしない
      else if (dy >= SLOP) pressed = null;
    });
    frame.addEventListener('pointerup', (e) => {
      if (pressed?.id !== e.pointerId) return;
      if (!pressed.moving) moveTo(e.clientX);
      pressed = null;
    });
    frame.addEventListener('pointercancel', () => {
      pressed = null;
    });
    range.addEventListener('input', () => show(Number(range.value)));
  }
}
