// クリアのカードのコードを隠し、指でこすると出てくる銀色の面（docs/specs/find-game-scratch-code.md）。
// 面の描き方と数え方は、画像トラッキングの部品の面（part-scratch.js）と分け合う
/** なぞった所が消える幅の半分（CSS のピクセル） */
const RADIUS = 14;
/** こすった広さを数えるます目 */
const CELL = 8;
/** これだけこすったら、残りの面も消す */
export const ENOUGH = 0.5;
/** 面に出す文（13 文字） */
export const TEXT = 'ここを指でこすってください';
const TEXT_SIZE = 16;

/** 点と線分の距離 */
function distanceTo(px, py, x0, y0, x1, y1) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const length = dx * dx + dy * dy;
  const t = length === 0 ? 0 : ((px - x0) * dx + (py - y0) * dy) / length;
  const at = Math.min(1, Math.max(0, t));
  return Math.hypot(px - x0 - dx * at, py - y0 - dy * at);
}

/** こすった広さを数える（radius は消える幅の半分、cell はます目の大きさ）。返した関数に、なぞった線の両端を渡すと、これまでにこすった割合（0〜1）を返す */
export function createScratchGrid(width, height, radius = RADIUS, cell = CELL) {
  const cells = [];
  for (let y = cell / 2; y < height; y += cell) {
    for (let x = cell / 2; x < width; x += cell) cells.push({ x, y, rubbed: false });
  }
  let count = 0;
  return (x0, y0, x1, y1) => {
    for (const spot of cells) {
      if (spot.rubbed || distanceTo(spot.x, spot.y, x0, y0, x1, y1) > radius) continue;
      spot.rubbed = true;
      count++;
    }
    return count / cells.length;
  };
}

/** 銀色の面と文を描く。この後に描く線は、面を消す */
export function paintSilver(ctx, width, height, { size, radius }) {
  const silver = ctx.createLinearGradient(0, 0, width, height);
  silver.addColorStop(0, '#c3c8cf');
  silver.addColorStop(0.45, '#e9ebee');
  silver.addColorStop(1, '#bcc2ca');
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = silver;
  ctx.fillRect(0, 0, width, height);
  ctx.font = `700 ${size}px "Hiragino Sans", "Yu Gothic", "Noto Sans JP", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#24272c';
  ctx.fillText(TEXT, width / 2, height / 2);
  // ここから先に描く線は、面を消す
  ctx.globalCompositeOperation = 'destination-out';
  ctx.lineWidth = radius * 2;
  ctx.lineCap = 'round';
}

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
    rub = createScratchGrid(width, height);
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
