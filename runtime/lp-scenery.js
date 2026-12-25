// 開始画面（LP）の後ろで、体験の景色をゆっくり回して見せる（docs/specs/lp-turning-scenery.md）
const TURN_SECONDS = 120;
/** 回り始めてから、ふつうの速さになるまでの秒数 */
const EASE = 3;

/**
 * canvas は描く先（three.js の renderer を作った後のもの。描画が戻ったときの準備を、three.js が先に済ませる）。
 * image()（いま描ける景色の画像。まだ届いていなければ null）が届いたら、draw(angle)（正面から右へ angle（rad）の
 * 向きを描く）で描き始める。turning が false なら正面のまま止め、画像か画面の大きさが変わったとき・描画が戻ったときだけ描き直す。
 * LP が景色を回す背景（#lpShade）でなければ何もしない。返す関数を呼ぶと、描くのをやめて片付ける
 */
export function startLpScenery({ canvas, image, draw, turning }) {
  if (!document.getElementById('lpShade')) return () => {};
  let angle = 0;
  let time = 0;
  let last = null;
  let drawn = null;
  let frame = requestAnimationFrame(step);

  function step(now) {
    frame = requestAnimationFrame(step);
    const current = image();
    if (current === null) return;
    if (turning) {
      // ほかのタブから戻ったときに、景色が跳ばないようにする
      const dt = last === null ? 0 : Math.min((now - last) / 1000, 0.05);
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
  // 大きさが変わると・ブラウザに打ち切られた描画が戻ると、描いた絵が消えている
  const redraw = () => {
    if (drawn !== null) draw(angle);
  };
  window.addEventListener('resize', redraw);
  canvas.addEventListener('webglcontextrestored', redraw);

  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', redraw);
    canvas.removeEventListener('webglcontextrestored', redraw);
    document.body.classList.remove('lp-scenery-on');
  };
}
