/**
 * 長い LP でも、開始ボタンを画面の中に残す（docs/specs/lp-start-button-in-view.md）。
 * ボタンが押せるようになったら、360 度・画像トラッキングのどちらの生成ページも呼ぶ
 */
export function keepStartInView() {
  const start = document.getElementById('start');
  const go = document.getElementById('go');
  // 重なっているかを CSS だけでは見分けられないので、並びの場所を測るための高さ 0 の目印を置く。
  // ボタンの後に置くと、直後の部品との間（#go + …）が消える
  const slot = document.createElement('div');
  slot.className = 'lp-start-slot';
  slot.setAttribute('aria-hidden', 'true');
  go.before(slot);

  const update = () => {
    const home =
      slot.getBoundingClientRect().bottom + Number.parseFloat(getComputedStyle(go).marginTop);
    const { top, height } = go.getBoundingClientRect();
    start.classList.toggle('lp-start-stuck', Math.abs(top - home) > 1);
    start.style.setProperty('--lp-go-height', `${height}px`);
  };
  start.classList.add('lp-start-keep');
  start.addEventListener('scroll', update, { passive: true });
  if (window.ResizeObserver) {
    const observer = new ResizeObserver(update);
    observer.observe(start);
    observer.observe(start.querySelector('.intro'));
  }
  update();
}

/** 開始画面の間、裏の体験中の部品をキーボードで選べず、読み上げソフトにも読まれないようにする（docs/specs/ar-keyboard.md） */
export function coverHud() {
  for (const hud of document.querySelectorAll('.hud')) hud.inert = true;
}

export function lpHasFocus() {
  return document.getElementById('start').contains(document.activeElement);
}

/**
 * 開始画面から体験に移る。押せなくした開始ボタンからはブラウザがフォーカスを外すので、開始ボタンを押してから
 * 許可の答えなどを待つときは、押した時点の lpHasFocus() を渡す
 */
export function leaveLp(hadFocus = lpHasFocus()) {
  document.getElementById('start').style.display = 'none';
  for (const hud of document.querySelectorAll('.hud')) hud.inert = false;
  if (!hadFocus) return;
  // 開始画面は体験中の部品より後ろにあり、そのままだと次の Tab がページの外へ出る。body にフォーカスして先頭に戻す
  document.body.tabIndex = -1;
  document.body.focus({ preventScroll: true });
  document.body.removeAttribute('tabindex');
}
