const WAIT_MS = 3000;
const STRAY_MS = 600;
/** 触れている指を待つ上限（ms）。離した知らせが届かない端末でも、案内のボタンを押せるようにする */
const HOLD_MAX_MS = 5000;
/** 画面を描く間隔がこれより空いたら、処理が詰まっていたとみなす（ms） */
const JAM_MS = 200;
/** 0.6 秒より短い詰まりで数え直す回数の上限。いつも描くのが遅い端末で、押せない時間を延ばし続けない */
const JAM_MAX = 2;

/**
 * 案内が出た・消えた直後の指を、見えない板で受け止める関数を返す。写真の「保存・共有」を押そうとした指の下に「開き直す」が
 * 出ると写真を失い、「閉じる」を 2 回押すと 2 回目が裏の写真のボタンや 3D の物に当たる
 */
function createShield() {
  // 板より前から触れていた指も、板が外れた後に離すと別の部品を押すので、触れている指をいつも数えておく
  const pressed = new Set();
  let board = null;
  let frame = null;
  let limit = null;

  function remove() {
    cancelAnimationFrame(frame);
    clearTimeout(limit);
    board.remove();
    board = null;
  }

  // 離してから数え直す。スマホの click は離した少し後に、離した所にある部品へ届く
  function wait() {
    cancelAnimationFrame(frame);
    if (board === null || pressed.size > 0) return;
    let start = performance.now();
    let last = start;
    let jams = 0;
    // 描画が戻った直後は処理が詰まり、その間に触れた指の知らせは、詰まりが解けた後に届く。タイマーだけで外すと
    // 知らせより先に外れるので、詰まったら数え直し、時間が来ても、もう 1 回描くまで待つ
    const tick = () => {
      const before = last;
      last = performance.now();
      const gap = last - before;
      if (gap > STRAY_MS || (gap > JAM_MS && jams < JAM_MAX)) {
        start = last;
        jams += 1;
      } else if (before - start >= STRAY_MS) return remove();
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  }

  const listen = (type, fn) => window.addEventListener(type, fn, true);
  listen('pointerdown', (event) => {
    // 最初の指なら、ほかに触れている指は無い（離した知らせが届かなかった指を残さない）
    if (event.isPrimary) pressed.clear();
    pressed.add(event.pointerId);
    wait();
  });
  const release = (event) => {
    pressed.delete(event.pointerId);
    wait();
  };
  listen('pointerup', release);
  listen('pointercancel', release);
  // 端末が操作を取り上げると、これだけが届くことがある。押していた部品がページから外れたときは、触れたままでも
  // document に届くので数えない
  listen('lostpointercapture', (event) => {
    if (event.target !== document) release(event);
  });

  return () => {
    if (board === null) {
      board = document.createElement('div');
      board.className = 'context-lost-shield';
      document.body.append(board);
    }
    clearTimeout(limit);
    limit = setTimeout(remove, HOLD_MAX_MS);
    wait();
  };
}

/**
 * 3D の描画がブラウザに打ち切られ、戻らないときに、理由と「開き直す」「閉じる」を出す（docs/specs/ar-context-lost.md）。
 * 戻すかどうかを決めるのはブラウザで、戻ったときの作り直しは three.js が行う。
 * 返したもの: watch(canvas, { heals })（heals が false の canvas は、描画が戻っても絵が元どおりにならない）
 */
export function createContextGuard({ reload = () => window.location.reload() } = {}) {
  const shield = createShield();
  const lost = new Set();
  let timer = null;
  let box = null;
  let modals = [];
  let closed = false; // 「閉じる」を押した。次に打ち切られるまで出し直さない

  function show() {
    timer = null;
    box = document.createElement('div');
    box.className = 'panel context-lost';
    box.setAttribute('role', 'alert');
    const heading = document.createElement('h2');
    heading.textContent = '3D の画面が止まりました';
    const text = document.createElement('p');
    text.textContent = '開き直すと、もう一度はじめから体験できます。';
    const again = document.createElement('button');
    again.type = 'button';
    again.className = 'btn btn-main';
    again.textContent = '開き直す';
    again.addEventListener('click', () => reload());
    // 撮った写真の保存や、クリアのカード（景品の案内）を隠すことがある。開き直すと消えるので、先に見られるようにする
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'btn-close';
    close.setAttribute('aria-label', '閉じる');
    close.innerHTML = '<i class="icon icon-close" aria-hidden="true"></i>';
    close.addEventListener('click', () => {
      closed = true;
      hide();
    });
    box.append(close, heading, text, again);
    document.body.append(box);
    // aria-modal の画面（撮った写真）の外にある部品は、読み上げソフトで移れない
    modals = [...document.querySelectorAll('[aria-modal="true"]')];
    for (const modal of modals) modal.setAttribute('aria-modal', 'false');
    shield();
  }

  function hide() {
    if (box === null) return;
    box.remove();
    box = null;
    for (const modal of modals) modal.setAttribute('aria-modal', 'true');
    shield();
  }

  function update() {
    // 隠れている間に打ち切られ、見えたときに戻ることが多いので、見えてから数える
    if (lost.size === 0 || document.visibilityState === 'hidden') {
      clearTimeout(timer);
      timer = null;
    } else if (box === null && !closed) timer ??= setTimeout(show, WAIT_MS);
    if (lost.size === 0) hide();
  }

  document.addEventListener('visibilitychange', update);
  return {
    watch(canvas, { heals = true } = {}) {
      canvas.addEventListener('webglcontextlost', () => {
        lost.add(canvas);
        closed = false;
        update();
      });
      if (!heals) return;
      canvas.addEventListener('webglcontextrestored', () => {
        lost.delete(canvas);
        update();
      });
    },
  };
}
