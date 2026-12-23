// 撮影ボタンのセルフタイマー（docs/specs/photo-timer.md）
const CHOICES = [0, 3, 10];
/** 数え始めてからこの時間（ms）は「中止」を受け付けない（続けて押した 2 回目で止まらないように） */
const DOUBLE_TAP = 500;

/**
 * shutter = 撮影ボタン、choice = 秒数のボタン、count = 残りの秒数を出す所。
 * isBusy が true の間（写真を作っている・プレビューを出している）は、撮影ボタンを押しても何もしない
 */
export function bindPhotoTimer({ shutter, choice, count, isBusy, shoot }) {
  let seconds = 0;
  let counting = null; // { left, startedAt, timer }

  function show() {
    shutter.textContent = counting ? '中止' : '撮影';
    choice.disabled = counting !== null;
    count.textContent = counting ? String(counting.left) : '';
  }

  function stop() {
    if (!counting) return;
    clearInterval(counting.timer);
    counting = null;
    show();
  }

  function tick() {
    counting.left -= 1;
    if (counting.left > 0) {
      show();
      return;
    }
    stop();
    shoot();
  }

  choice.addEventListener('click', () => {
    seconds = CHOICES[(CHOICES.indexOf(seconds) + 1) % CHOICES.length];
    choice.textContent = `タイマー ${seconds === 0 ? 'なし' : `${seconds}秒`}`;
  });

  shutter.addEventListener('click', () => {
    if (counting) {
      if (performance.now() - counting.startedAt >= DOUBLE_TAP) stop();
      return;
    }
    if (isBusy()) return;
    if (seconds === 0) {
      shoot();
      return;
    }
    counting = { left: seconds, startedAt: performance.now(), timer: setInterval(tick, 1000) };
    show();
  });
  // 押したままの Enter は click がくり返し届き、始めては止めるをくり返す
  shutter.addEventListener('keydown', (e) => {
    if (e.repeat && e.key === 'Enter') e.preventDefault();
  });

  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !counting) return;
    // 同じ Esc でクリアのメッセージまで閉じないよう、処理したことを残す
    e.preventDefault();
    stop();
  });
  // 隠れている間は描画が止まり、戻ったとたんに撮られてしまう
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') stop();
  });
}
