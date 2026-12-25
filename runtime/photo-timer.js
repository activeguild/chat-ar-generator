// 撮影ボタンのセルフタイマー（docs/specs/photo-timer.md）
const CHOICES = [0, 3, 10];
/** 「撮影」「中止」が入れ替わってからこの時間（ms）は押されても働かせない（続けて押した 2 回目が、逆の働きになるため） */
const DOUBLE_TAP = 500;

function ignoreHeldEnter(e) {
  if (e.repeat && e.key === 'Enter') e.preventDefault();
}

/**
 * 撮影のボタンへフォーカスを戻す。カードが開いている間は操作の帯をしまっていて受け取れないので、カードの「閉じる」に移す
 * （どこにも移さないと、キーボードや読み上げソフトで操作している人が、いる場所を見失う）
 */
export function focusShutter(shutter) {
  const card = '#done.dialog:not([hidden]) .btn-close, .part-info:not([hidden]) .btn-close';
  const shown = getComputedStyle(shutter).visibility !== 'hidden';
  (shown ? shutter : document.querySelector(card))?.focus({ preventScroll: true });
}

/** 写真のプレビューが開いてからこの時間（ms）は、保存・閉じるを操作できなくする */
const HOLD = 600;
/** 触れている指を待つ上限（ms）。離した知らせが届かない端末でも、キーボード・読み上げソフトで閉じられるようにする */
const HOLD_MAX = 5000;

/**
 * row = プレビューのボタンの列。返す関数を、プレビューを開いたときに呼ぶ。
 * タイマーでは操作の途中に開くので、指の下に出た「閉じる」で写真を失わないようにする。クリックの時刻で見分けると、
 * 遅く離した指・読み上げソフトの操作を取り違えるので、列ごと inert にして受け付けない。
 * スマホのクリックは離した所にあるボタンに届くので、触れている間は戻さず、離してから数え直す
 */
export function bindPhotoButtons(row, onReady) {
  const touching = new Set();
  let timer = 0;
  let limit = 0;

  function release() {
    clearTimeout(timer);
    clearTimeout(limit);
    row.inert = false;
    onReady();
  }

  function wait() {
    clearTimeout(timer);
    if (touching.size > 0) return;
    timer = setTimeout(release, HOLD);
  }

  window.addEventListener(
    'pointerdown',
    (e) => {
      // 最初の指なら、ほかに触れている指は無い（離した知らせが届かなかった指を残さない）
      if (e.isPrimary) touching.clear();
      touching.add(e.pointerId);
      if (row.inert) wait();
    },
    true,
  );
  // 端末が操作を取り上げると、lostpointercapture だけが届くことがある
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    window.addEventListener(
      type,
      (e) => {
        touching.delete(e.pointerId);
        if (row.inert) wait();
      },
      true,
    );
  }
  row.addEventListener('keydown', ignoreHeldEnter);
  return () => {
    row.inert = true;
    limit = setTimeout(release, HOLD_MAX);
    wait();
  };
}

/**
 * shutter = 撮影ボタン（数えている間は counting を付け、中の「中止」を見せる）、choice = 秒数のボタン（名前は中の span）、count = 残りの秒数を出す所。
 * isBusy が true の間（写真を作っている・プレビューを出している）は、どちらのボタンを押しても何もしない。
 * 数えている途中で止めたら onCancel を呼ぶ。
 * 返す関数は、少なくとも atLeast 秒は数えてから撮る（数えている・撮っている途中なら、その分をそのまま続ける）
 */
export function bindPhotoTimer({ shutter, choice, count, isBusy, shoot, onCancel }) {
  let seconds = 0;
  let counting = null; // { left, timer }
  let changedAt = -DOUBLE_TAP; // 数え始めた・止めた時刻

  function show() {
    shutter.classList.toggle('counting', counting !== null);
    document.body.classList.toggle('photo-counting', counting !== null);
    shutter.setAttribute('aria-label', counting ? '中止' : '撮影');
    choice.disabled = counting !== null;
    count.textContent = counting ? String(counting.left) : '';
  }

  function stop() {
    clearInterval(counting.timer);
    counting = null;
    changedAt = performance.now();
    show();
  }

  function cancel() {
    if (!counting) return;
    stop();
    onCancel();
  }

  function start(from) {
    counting = { left: from, timer: setInterval(tick, 1000) };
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
    choice.querySelector('span').textContent = seconds === 0 ? 'タイマー' : `${seconds}秒`;
    choice.setAttribute('aria-label', `タイマー ${seconds === 0 ? 'なし' : `${seconds}秒`}`);
  });

  shutter.addEventListener('click', () => {
    if (performance.now() - changedAt < DOUBLE_TAP) return;
    if (counting) {
      cancel();
      return;
    }
    if (isBusy()) return;
    if (seconds === 0) {
      shoot();
      return;
    }
    start(seconds);
  });
  // 押したままの Enter は click がくり返し届き、始めては止めるをくり返す
  shutter.addEventListener('keydown', ignoreHeldEnter);

  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !counting) return;
    // 同じ Esc でクリアのメッセージまで閉じないよう、処理したことを残す
    e.preventDefault();
    cancel();
  });
  // 隠れている間は描画が止まり、戻ったとたんに撮られてしまう
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') cancel();
  });

  return (atLeast) => {
    if (!counting && !isBusy()) start(Math.max(seconds, atLeast));
  };
}
