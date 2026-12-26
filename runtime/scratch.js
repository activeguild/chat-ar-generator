// クリアのカードのコードを隠し、指でこすると出てくる銀色の面（docs/specs/find-game-scratch-code.md）
import { createScratchGrid, ENOUGH, paintSilver, TEXT } from './scratch-surface.js';

/** なぞった所が消える幅の半分（CSS のピクセル） */
const RADIUS = 14;
/** こすった広さを数えるます目 */
const CELL = 8;
const TEXT_SIZE = 16;

/**
 * 面をこすれるようにする。面の無いカードでは何もしない。全部出すとカードの中身が縮むので、resized で収め直してもらう。
 * 返したもの: lay()（カードを出した後に呼ぶ。面を枠の大きさに敷く）、cover()（遊び直した。また隠す）
 */
export function startScratch(resized) {
  const canvas = document.getElementById('doneCover');
  if (!canvas) return { lay: () => undefined, cover: () => undefined };
  const reveal = document.getElementById('doneReveal');
  const box = canvas.previousElementSibling;
  const ctx = canvas.getContext('2d');
  let covered = false;
  // 敷いた面の大きさ。同じ大きさなら、カードを出し直してもこすった分を残す
  let painted = '';
  let rub = null;
  /** なぞっている指と、最後の位置 */
  let finger = null;

  function setCovered(value) {
    covered = value;
    painted = '';
    finger = null;
    canvas.classList.toggle('gone', !value);
    reveal.hidden = !value;
    // 面の下のコードと「コピー」を、キー・読み上げ・文字の選択でも触れなくする
    box.toggleAttribute('inert', value);
  }
  function uncover() {
    const focused = document.activeElement === reveal;
    setCovered(false);
    // ボタンが消えてフォーカスが落ちる前に移す
    if (focused) document.getElementById('doneCopy').focus();
    resized();
  }
  function lay() {
    const width = canvas.offsetWidth;
    const height = canvas.offsetHeight;
    const size = `${width}x${height}`;
    // カードを閉じている間は大きさが無い
    if (!covered || width === 0 || size === painted) return;
    painted = size;
    finger = null;
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    // 狭い枠でも 1 行に収める
    const textSize = Math.min(TEXT_SIZE, (width - 24) / TEXT.length);
    paintSilver(ctx, width, height, { size: textSize, radius: RADIUS });
    rub = createScratchGrid(width, height, RADIUS, CELL);
  }
  function rubTo(e) {
    // カードは小さい所から広がって出るので、その途中は見えている大きさが違う
    const { left, top, width, height } = canvas.getBoundingClientRect();
    // なぞっている途中でカードが閉じた。大きさ 0 で割ると、全部こすったことになる
    if (width === 0 || height === 0) {
      finger = null;
      return;
    }
    const x = ((e.clientX - left) * canvas.offsetWidth) / width;
    const y = ((e.clientY - top) * canvas.offsetHeight) / height;
    // 長さ 0 の線は描かれないので、押しただけの 1 点にもわずかな長さを付ける
    const from = finger ?? { x: x - 0.01, y };
    finger = { id: e.pointerId, x, y };
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(x, y);
    ctx.stroke();
    if (rub(from.x, from.y, x, y) >= ENOUGH) uncover();
  }

  // 描けない端末では、コードを受け取れなくならないよう、始めから見せる
  setCovered(ctx !== null);
  if (ctx === null) return { lay, cover: () => undefined };

  canvas.addEventListener('pointerdown', (e) => {
    if (!covered || !e.isPrimary || e.button !== 0) return;
    // マウスでなぞったときに、カードの文を選ばせない
    e.preventDefault();
    finger = null;
    canvas.setPointerCapture(e.pointerId);
    rubTo(e);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (finger?.id === e.pointerId) rubTo(e);
  });
  const release = (e) => {
    if (finger?.id === e.pointerId) finger = null;
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  // 別のアプリから戻ったときなどに、ブラウザが描いた物を捨てて作り直すと、面は透明に、線の描き方は元に戻る
  canvas.addEventListener('contextrestored', () => {
    painted = '';
    lay();
  });
  reveal.addEventListener('click', uncover);
  if (window.ResizeObserver) new ResizeObserver(lay).observe(canvas);
  return { lay, cover: () => setCovered(true) };
}
