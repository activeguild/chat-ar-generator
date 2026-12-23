const WAIT_MS = 3000;

/**
 * 3D の描画がブラウザに打ち切られ、戻らないときに、理由と「開き直す」を出す（docs/specs/ar-context-lost.md）。
 * 戻すかどうかを決めるのはブラウザで、戻ったときの作り直しは three.js が行う。
 * 返したもの: watch(canvas, { heals })（heals が false の canvas は、描画が戻っても絵が元どおりにならない）、
 * lost()（いま描けない canvas があるか）
 */
export function createContextGuard({ reload = () => window.location.reload() } = {}) {
  const lost = new Set();
  let timer = null;
  let box = null;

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
    box.append(text, again);
    document.body.append(box);
  }

  function update() {
    // 隠れている間に打ち切られ、見えたときに戻ることが多いので、見えてから数える
    if (lost.size === 0 || document.visibilityState === 'hidden') {
      clearTimeout(timer);
      timer = null;
    } else if (box === null) timer ??= setTimeout(show, WAIT_MS);
    if (lost.size === 0) {
      box?.remove();
      box = null;
    }
  }

  document.addEventListener('visibilitychange', update);
  return {
    watch(canvas, { heals = true } = {}) {
      canvas.addEventListener('webglcontextlost', () => {
        lost.add(canvas);
        update();
      });
      if (!heals) return;
      canvas.addEventListener('webglcontextrestored', () => {
        lost.delete(canvas);
        update();
      });
    },
    lost: () => lost.size > 0,
  };
}
