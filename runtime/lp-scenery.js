// 開始画面（LP）の後ろで、体験の景色をゆっくり回して見せる（docs/specs/lp-turning-scenery.md）
const TURN_SECONDS = 120;
/** 回り始めてから、ふつうの速さになるまでの秒数 */
const EASE = 3;

/** LP の編集画面で、描いた景色の絵を次に組み直すページのために残す（使うのは src/lib/ar360/page.ts の lpStill） */
export function keepStill(canvas, pano) {
  try {
    const image = canvas.toDataURL('image/jpeg', 0.85);
    sessionStorage.setItem('ar360-lp-still', JSON.stringify({ key: pano.dataset.still, image }));
  } catch (err) {
    console.warn(err);
  }
}

/** これより長く（秒）間が空いたら、ほかのタブにいたとみなし、その間は回さない */
const AWAY = 0.5;

/**
 * canvas は描く先（three.js の renderer を作った後のもの。描画が戻ったときの準備を、three.js が先に済ませる）。
 * image()（いま描ける景色の画像。まだ届いていなければ null）が届いたら、draw(angle)（正面から右へ angle（rad）の
 * 向きを描く）で描き始める。turning が false なら正面のまま止め、画像か画面の大きさが変わったとき・描画が戻ったときだけ描き直す。
 * ブラウザが描画を打ち切っている間は、下に敷いた、ぼかした景色を見せる。
 * LP が景色を回す背景（#lpShade）でなければ何もしない。返す関数を呼ぶと、描くのをやめて片付ける
 */
export function startLpScenery({ canvas, image, draw, turning }) {
  if (!document.getElementById('lpShade')) return () => {};
  let angle = 0;
  let time = 0;
  let last = null;
  let drawn = null;
  let lost = false;
  let frame = requestAnimationFrame(step);

  function step(now) {
    frame = requestAnimationFrame(step);
    const current = image();
    if (lost || current === null) return;
    if (turning) {
      const gap = last === null ? 0 : (now - last) / 1000;
      const dt = gap > AWAY ? 0 : gap;
      last = now;
      time += dt;
      angle += ((2 * Math.PI) / TURN_SECONDS) * Math.min(1, time / EASE) * dt;
    } else if (current === drawn) return;
    draw(angle);
    if (drawn === null) {
      if (!turning) document.getElementById('lpPano').style.transition = 'none';
      document.body.classList.add('lp-scenery-on');
    }
    drawn = current;
  }
  // 大きさが変わると、描いた絵が消えている
  const redraw = () => {
    if (drawn !== null) draw(angle);
  };
  const lose = () => {
    lost = true;
    drawn = null;
    document.body.classList.remove('lp-scenery-on');
  };
  const restore = () => {
    lost = false;
  };
  window.addEventListener('resize', redraw);
  canvas.addEventListener('webglcontextlost', lose);
  canvas.addEventListener('webglcontextrestored', restore);

  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', redraw);
    canvas.removeEventListener('webglcontextlost', lose);
    canvas.removeEventListener('webglcontextrestored', restore);
    document.body.classList.remove('lp-scenery-on');
  };
}
