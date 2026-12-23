const WAIT_MS = 3000;
const STRAY_MS = 600;
/** 触れている指を待つ上限（ms）。離した知らせが届かない端末でも、案内のボタンを押せるようにする */
const HOLD_MAX_MS = 5000;

/**
 * 案内が出た・消えた直後の指を、見えない板で受け止める関数を返す。写真の「保存・共有」を押そうとした指の下に「開き直す」が
 * 出ると写真を失い、「閉じる」を 2 回押すと 2 回目が裏の写真のボタンや 3D の物に当たる
 */
function createShield() {
  // 板より前から触れていた指も、板が外れた後に離すと別の部品を押すので、触れている指をいつも数えておく
  const pressed = new Set();
  let board = null;
  let until = 0;
  let limit = null;
  const remove = () => {
    clearTimeout(limit);
    board?.remove();
    board = null;
  };
  const settle = () => {
    if (pressed.size === 0 && performance.now() >= until) remove();
  };
  const listen = (type, fn) => window.addEventListener(type, fn, true);
  listen('pointerdown', (event) => {
    // 最初の指なら、ほかに触れている指は無い（離した知らせが届かなかった指を残さない）
    if (event.isPrimary) pressed.clear();
    pressed.add(event.pointerId);
  });
  // 端末が操作を取り上げると、離した知らせが無く lostpointercapture だけが届くことがある
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    listen(type, (event) => {
      pressed.delete(event.pointerId);
      setTimeout(settle); // 続けて届く click も板で受ける
    });
  }
  return () => {
    until = performance.now() + STRAY_MS;
    setTimeout(settle, STRAY_MS);
    clearTimeout(limit);
    limit = setTimeout(remove, HOLD_MAX_MS);
    if (board !== null) return;
    board = document.createElement('div');
    board.className = 'context-lost-shield';
    // 指では、離した後の click が、そのとき下にある部品へ送られることがある
    board.addEventListener('touchend', (event) => event.preventDefault(), { passive: false });
    document.body.append(board);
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
  let closed = false; // 「閉じる」を押した。次に打ち切られるまで出し直さない

  function show() {
    timer = null;
    box = document.createElement('div');
    box.className = 'context-lost';
    box.setAttribute('role', 'alert');
    const text = document.createElement('p');
    text.textContent = '3D の画面が止まりました。開き直すと、もう一度はじめから体験できます';
    const again = document.createElement('button');
    again.type = 'button';
    again.textContent = '開き直す';
    again.addEventListener('click', () => reload());
    // 撮った写真の保存や、クリアのカード（景品の案内）を隠すことがある。開き直すと消えるので、先に見られるようにする
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '閉じる';
    close.addEventListener('click', () => {
      closed = true;
      hide();
    });
    box.append(text, again, close);
    document.body.append(box);
    shield();
  }

  function hide() {
    if (box === null) return;
    box.remove();
    box = null;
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
