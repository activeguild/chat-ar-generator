const WAIT_MS = 3000;
const STRAY_MS = 600; // 案内が出る・消える前から押そうとしていた、同じ場所の別のボタンとみなす長さ

/**
 * 3D の描画がブラウザに打ち切られ、戻らないときに、理由と「開き直す」「閉じる」を出す（docs/specs/ar-context-lost.md）。
 * 戻すかどうかを決めるのはブラウザで、戻ったときの作り直しは three.js が行う。
 * 返したもの: watch(canvas, { heals })（heals が false の canvas は、描画が戻っても絵が元どおりにならない）
 */
export function createContextGuard({ reload = () => window.location.reload() } = {}) {
  const lost = new Set();
  let timer = null;
  let box = null;
  let closed = false; // 「閉じる」を押した。次に打ち切られるまで出し直さない

  function show() {
    timer = null;
    const shownAt = performance.now();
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
      // 続けて押した 2 回目を、下にある写真の「閉じる」などに届けない
      const swallow = (event) => {
        event.preventDefault();
        event.stopPropagation();
      };
      window.addEventListener('click', swallow, true);
      setTimeout(() => window.removeEventListener('click', swallow, true), STRAY_MS);
    });
    box.append(text, again, close);
    // 写真の「保存・共有」を押そうとした指の下に「開き直す」が出ると、写真を失う
    const stop = (event) => {
      if (performance.now() - shownAt < STRAY_MS) event.stopPropagation();
    };
    box.addEventListener('click', stop, true);
    document.body.append(box);
  }

  function hide() {
    box?.remove();
    box = null;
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
