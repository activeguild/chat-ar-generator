// 撮影ボタンのセルフタイマー（docs/specs/photo-timer.md）
const CHOICES = [0, 3, 10];
/** 「撮影」「中止」が入れ替わってからこの時間（ms）は押されても働かせない（続けて押した 2 回目が、逆の働きになるため） */
const DOUBLE_TAP = 500;

function ignoreHeldEnter(e) {
  if (e.repeat && e.key === 'Enter') e.preventDefault();
}

/** 写真のプレビューが開いてからこの時間（ms）に届いた操作は、開く前の画面へのものとみなす */
const STRAY_CLICK = 600;

/**
 * タイマーでは操作の途中に写真のプレビューが開くので、指の下に出た「閉じる」で写真を失わないように、直後の操作を捨てる。
 * 返す関数を、開いたときに呼ぶ
 */
export function guardPhotoView(view) {
  let openedAt = 0;
  view.addEventListener(
    'click',
    (e) => {
      if (e.timeStamp - openedAt >= STRAY_CLICK) return;
      e.preventDefault();
      e.stopPropagation();
    },
    true,
  );
  view.addEventListener('keydown', ignoreHeldEnter);
  return () => {
    openedAt = performance.now();
  };
}

/**
 * shutter = 撮影ボタン、choice = 秒数のボタン、count = 残りの秒数を出す所。
 * isBusy が true の間（写真を作っている・プレビューを出している）は、どちらのボタンを押しても何もしない
 */
export function bindPhotoTimer({ shutter, choice, count, isBusy, shoot }) {
  let seconds = 0;
  let counting = null; // { left, timer }
  let changedAt = -DOUBLE_TAP; // 数え始めた・止めた時刻

  function show() {
    shutter.textContent = counting ? '中止' : '撮影';
    choice.disabled = counting !== null;
    count.textContent = counting ? String(counting.left) : '';
  }

  function stop() {
    if (!counting) return;
    clearInterval(counting.timer);
    counting = null;
    changedAt = performance.now();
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
    if (isBusy()) return;
    seconds = CHOICES[(CHOICES.indexOf(seconds) + 1) % CHOICES.length];
    choice.textContent = `タイマー ${seconds === 0 ? 'なし' : `${seconds}秒`}`;
  });

  shutter.addEventListener('click', () => {
    if (performance.now() - changedAt < DOUBLE_TAP) return;
    if (counting) {
      stop();
      return;
    }
    if (isBusy()) return;
    if (seconds === 0) {
      shoot();
      return;
    }
    counting = { left: seconds, timer: setInterval(tick, 1000) };
    changedAt = performance.now();
    show();
  });
  // 押したままの Enter は click がくり返し届き、始めては止めるをくり返す
  shutter.addEventListener('keydown', ignoreHeldEnter);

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
