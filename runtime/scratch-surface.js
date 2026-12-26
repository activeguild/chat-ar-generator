// こすって出す銀色の面の、描き方と数え方。クリアのカードのコード（scratch.js）と、画像トラッキングの部品（part-scratch.js）が使う。
// 前からある scratch.js に足すと、端末に残った前の scratch.js と組み合わさったとき、名前が足りずにページ全体が始まらない

/** これだけこすったら、残りの面も消す */
export const ENOUGH = 0.5;
/** 面に出す文（13 文字） */
export const TEXT = 'ここを指でこすってください';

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
export function createScratchGrid(width, height, radius, cell) {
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
