/** 背景と同じ色とみなす、赤・緑・青それぞれの差（JPEG のノイズを吸収する。決定 4） */
const NEAR = 24;
/** 背景の色を選ぶときに、近い色をまとめる段の幅 */
const BIN = 16;
/** これより薄い画素は、元から透明とみなす */
const CLEAR = 16;
/** JPEG で、絵から離れて浮いた点をごみとみなす、背景との差と画素の数（決定 8） */
const DUST = { near: NEAR * 2, pixels: 8 };
/** JPEG で、混ざった色とみなす、計算した色との差（先に狭い方で探す）。JPEG は色を粗く記録するので、縁で色がずれる */
const BLEND = [NEAR, 40];
/** JPEG で、絵の色が背景ににじんだ所とみなす、絵の色の割合・絵からの画素数・計算した色との差（決定 6） */
const BLEED = { share: 0.25, reach: 3, tolerance: 18 };
/**
 * JPEG で、にじみを消して透明な所に接したときに一緒に消す、背景の色のかたまりの画素の数（決定 8）。
 * 小さな文字のすき間を消すためで、小さな白目も抜けることがある
 */
const POCKET = 32;
/** にじみと小さなかたまりの掃除を繰り返す、多くても回す数 */
const SWEEPS = 4;
/** 同じ色が続く面とみなす差 */
const FLAT = 4;
/** 残し方の表の値。透明にする所・それに接する縁・内側 */
const GONE = 0;
const EDGE = 1;
const INNER = 2;

type Rgb = [number, number, number];

/** clear = すでに透明、mixed = 背景が 1 色でない、empty = 何も残らない（どれも画素は変えない） */
export type CutOutResult = 'done' | 'clear' | 'mixed' | 'empty';

/**
 * 背景の色を透明にする（docs/specs/image-cutout.md）。data を書きかえる。
 * all が false なら、画像の縁につながっている所だけを透明にする。jpeg なら、JPEG の記録で生じた、絵のまわりの
 * にじみと点も透明にする（ノイズの無い PNG では、薄い色もすべて絵として残す）
 */
export function cutOut(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  { all, jpeg }: { all: boolean; jpeg: boolean },
): CutOutResult {
  const border = borderPixels(width, height);
  const solid = border.filter((p) => alphaAt(data, p) >= CLEAR);
  if (solid.length * 2 < border.length) return 'clear';
  const back = commonColor(data, solid);
  const same = solid.filter((p) => distance(data, p, back) <= NEAR);
  if (same.length * 2 < border.length) return 'mixed';

  const isBack = (p: number) => alphaAt(data, p) < CLEAR || distance(data, p, back) <= NEAR;
  const depth = all
    ? everyBack(width * height, isBack)
    : connectedBack(border, width, height, isBack);
  markEdges(depth, width, height);
  if (jpeg) {
    // 小さなかたまりを消すと、その内側のにじみが新しく縁に出るので、掃除し直す
    for (let i = 0; i < SWEEPS; i++) {
      sweepBleed(data, depth, width, height, back);
      if (!sweepPockets(data, depth, width, height, back)) break;
    }
    sweepDust(data, depth, width, height, back);
  }
  if (depth.every((d) => d === GONE)) return 'empty';
  softenEdges(data, depth, width, height, back, jpeg ? BLEND : [NEAR]);
  for (let p = 0; p < depth.length; p++) if (depth[p] === GONE) data[p * 4 + 3] = 0;
  return 'done';
}

const alphaAt = (data: Uint8ClampedArray, p: number) => data[p * 4 + 3] as number;

const colorAt = (data: Uint8ClampedArray, p: number) =>
  [data[p * 4], data[p * 4 + 1], data[p * 4 + 2]] as Rgb;

/** 赤・緑・青の差のうち、いちばん大きいもの */
function distance(data: Uint8ClampedArray, p: number, [r, g, b]: Rgb): number {
  return Math.max(
    Math.abs((data[p * 4] as number) - r),
    Math.abs((data[p * 4 + 1] as number) - g),
    Math.abs((data[p * 4 + 2] as number) - b),
  );
}

function borderPixels(width: number, height: number): number[] {
  const pixels: number[] = [];
  for (let y = 0; y < height; y++) {
    const step = y === 0 || y === height - 1 ? 1 : Math.max(1, width - 1);
    for (let x = 0; x < width; x += step) pixels.push(y * width + x);
  }
  return pixels;
}

/** いちばん多い色（近い色をまとめた組の平均） */
function commonColor(data: Uint8ClampedArray, pixels: number[]): Rgb {
  const bins = new Map<string, { count: number; sum: Rgb }>();
  for (const p of pixels) {
    const color = colorAt(data, p);
    const key = color.map((v) => Math.floor(v / BIN)).join();
    const bin = bins.get(key) ?? { count: 0, sum: [0, 0, 0] };
    bin.count += 1;
    bin.sum = bin.sum.map((v, i) => v + (color[i] as number)) as Rgb;
    bins.set(key, bin);
  }
  const most = [...bins.values()].reduce((a, b) => (b.count > a.count ? b : a));
  return most.sum.map((v) => v / most.count) as Rgb;
}

/** 透明にする所を GONE、残す所を INNER にした表 */
function everyBack(size: number, isBack: (p: number) => boolean): Uint8Array {
  return new Uint8Array(size).map((_, p) => (isBack(p) ? GONE : INNER));
}

/** everyBack と同じ表。画像の縁から上下左右にたどれる所だけを GONE にする */
function connectedBack(
  border: number[],
  width: number,
  height: number,
  isBack: (p: number) => boolean,
): Uint8Array {
  const depth = new Uint8Array(width * height).fill(INNER);
  // 4096×4096 画素でも足りるよう、配列を伸ばさずに画素の数だけ先に取る（1 画素は 1 度しか積まない）
  const stack = new Int32Array(width * height);
  let count = 0;
  const visit = (p: number) => {
    if (depth[p] === GONE || !isBack(p)) return;
    depth[p] = GONE;
    stack[count++] = p;
  };
  for (const p of border) visit(p);
  while (count > 0) {
    const p = stack[--count] as number;
    const x = p % width;
    if (x > 0) visit(p - 1);
    if (x < width - 1) visit(p + 1);
    if (p >= width) visit(p - width);
    if (p < width * (height - 1)) visit(p + width);
  }
  return depth;
}

/** p のまわり（reach 画素まで。p を含む）を順に見る */
function around(
  p: number,
  reach: number,
  width: number,
  height: number,
  look: (q: number) => void,
): void {
  const x = p % width;
  const y = Math.floor(p / width);
  for (let v = Math.max(0, y - reach); v <= Math.min(height - 1, y + reach); v++) {
    for (let u = Math.max(0, x - reach); u <= Math.min(width - 1, x + reach); u++) {
      look(v * width + u);
    }
  }
}

/** にじみを消して透明な所に接した、背景の色の小さなかたまりを、透明にする所に加える。1 つでも加えたら true */
function sweepPockets(
  data: Uint8ClampedArray,
  depth: Uint8Array,
  width: number,
  height: number,
  back: Rgb,
): boolean {
  const isBackColor = (p: number) => depth[p] !== GONE && distance(data, p, back) <= NEAR;
  let swept = false;
  for (let p = 0; p < depth.length; p++) {
    if (depth[p] !== EDGE || !isBackColor(p)) continue;
    const pocket = new Set([p]);
    for (const q of pocket) {
      if (pocket.size > POCKET) break;
      around(q, 1, width, height, (r) => {
        if (isBeside(q, r, width) && isBackColor(r)) pocket.add(r);
      });
    }
    if (pocket.size > POCKET) continue;
    swept = true;
    for (const q of pocket) depth[q] = GONE;
    for (const q of pocket) exposeBeside(depth, q, width, height);
  }
  return swept;
}

/** 背景の中に残った点を、透明にする所に加える */
function sweepDust(
  data: Uint8ClampedArray,
  depth: Uint8Array,
  width: number,
  height: number,
  back: Rgb,
): void {
  for (let p = 0; p < depth.length; p++) {
    if (depth[p] === GONE) continue;
    // かたまりのいちばん上の左端からだけ調べる（淡い色の広い絵で、すべての画素から調べると遅い）
    if (depth[p - width] || (p % width > 0 && depth[p - 1])) continue;
    const spot = new Set([p]);
    let dust = true;
    // つながった画素を足しながらたどる。絵に届くか、大きすぎれば、ごみではない
    for (const q of spot) {
      dust = distance(data, q, back) <= DUST.near && spot.size <= DUST.pixels;
      if (!dust) break;
      around(q, 1, width, height, (r) => {
        if (depth[r] !== GONE) spot.add(r);
      });
    }
    if (dust) for (const q of spot) depth[q] = GONE;
  }
}

/** 残す所のうち、透明にする所に上下左右で接するものを EDGE にする */
function markEdges(depth: Uint8Array, width: number, height: number): void {
  for (let p = 0; p < depth.length; p++) {
    if (depth[p] === GONE) exposeBeside(depth, p, width, height);
  }
}

/** p の上下左右を EDGE にする。角だけで接する画素は、2 画素のふちの内側のことがあるので入れない */
function exposeBeside(depth: Uint8Array, p: number, width: number, height: number): void {
  around(p, 1, width, height, (q) => {
    if (depth[q] === INNER && isBeside(p, q, width)) depth[q] = EDGE;
  });
}

/** となり（角を含む）の p と q が、上下左右で接するか */
const isBeside = (p: number, q: number, width: number) =>
  Math.abs(q - p) === 1 || Math.abs(q - p) === width;

/** 縁から順に、絵の色が背景に薄くにじんだだけの画素を、透明にする所に加える */
function sweepBleed(
  data: Uint8ClampedArray,
  depth: Uint8Array,
  width: number,
  height: number,
  back: Rgb,
): void {
  const isBleed = (p: number) => {
    let far = distance(data, p, back);
    // 背景と同じ色なのに残っているのは、囲まれた所（R3）
    if (far <= NEAR || far > DUST.near || isFlat(data, depth, p, width, height, 2)) return false;
    const color = colorAt(data, p);
    let share = 1;
    around(p, BLEED.reach, width, height, (q) => {
      const d = distance(data, q, back);
      if (depth[q] === GONE || d <= far) return;
      const found = mixShare(color, colorAt(data, q), back, BLEED.tolerance);
      if (found === null) return;
      far = d;
      share = found;
    });
    return share <= BLEED.share;
  };
  for (let round = 0; round < BLEED.reach; round++) {
    const bleeds: number[] = [];
    for (let p = 0; p < depth.length; p++) if (depth[p] === EDGE && isBleed(p)) bleeds.push(p);
    for (const p of bleeds) depth[p] = GONE;
    for (const p of bleeds) exposeBeside(depth, p, width, height);
  }
}

/**
 * p から、上下左右の透明にする所の反対側へ steps 画素、同じ色が続くか。混ざった縁なら内側ほど絵の色に
 * 近づくので、続いていれば、平らなふちや絵そのもの
 */
function isFlat(
  data: Uint8ClampedArray,
  depth: Uint8Array,
  p: number,
  width: number,
  height: number,
  steps: number,
): boolean {
  const color = colorAt(data, p);
  let flat = 0;
  let mixed = 0;
  around(p, 1, width, height, (q) => {
    if (!isBeside(p, q, width) || depth[q] !== GONE) return;
    const step = p - q;
    // 画像の左右の端では、反対側が前後の行になる
    const x = (p % width) + (Math.abs(step) === width ? 0 : step * steps);
    if (x < 0 || x >= width || !depth[p + step]) return;
    const same = Array.from({ length: steps }, (_, i) => p + step * (i + 1)).every(
      (r) => depth[r] && distance(data, r, color) <= FLAT,
    );
    if (same) flat += 1;
    else mixed += 1;
  });
  return flat > 0 && mixed === 0;
}

/** 縁の画素を、背景ととなりの絵の色が混ざった色とみなせるときに、混ざった割合だけ透かして絵の色に戻す（決定 6） */
function softenEdges(
  data: Uint8ClampedArray,
  depth: Uint8Array,
  width: number,
  height: number,
  back: Rgb,
  tolerances: number[],
): void {
  // となりの画素を見て決めるので、全部を決め終わってから書きかえる
  const changes: { p: number; color: Rgb; alpha: number }[] = [];
  for (let p = 0; p < depth.length; p++) {
    if (depth[p] !== EDGE) continue;
    const near = distance(data, p, back);
    // 細い輪郭に囲まれた、背景と同じ色の所（R3）。透かすと消えてしまう
    if (near <= NEAR || isFlat(data, depth, p, width, height, 1)) continue;
    const others: { color: Rgb; far: number }[] = [];
    around(p, 1, width, height, (q) => {
      const d = distance(data, q, back);
      if (depth[q] === GONE || d <= near) return;
      // 内側の画素を先に見る。縁どうしは、内側の無い細い線のときだけ使う
      others.push({ color: colorAt(data, q), far: depth[q] === INNER ? d + 256 : d });
    });
    others.sort((a, b) => b.far - a.far);
    const mixed = colorAt(data, p);
    const blend = tolerances
      .flatMap((tolerance) =>
        others.map(({ color }) => ({ color, share: mixShare(mixed, color, back, tolerance) })),
      )
      .find(({ share }) => share !== null);
    if (blend === undefined) continue;
    changes.push({ p, color: blend.color, alpha: alphaAt(data, p) * (blend.share as number) });
  }
  for (const { p, color, alpha } of changes) data.set([...color, alpha], p * 4);
}

/** mixed が back に inner をどれだけ混ぜた色か（0〜1）。計算した色との差が tolerance を超えれば null */
function mixShare(mixed: Rgb, inner: Rgb, back: Rgb, tolerance: number): number | null {
  const toInner = inner.map((v, i) => v - (back[i] as number));
  const toMixed = mixed.map((v, i) => v - (back[i] as number));
  const length = toInner.reduce((sum, v) => sum + v * v, 0);
  const share = toInner.reduce((sum, v, i) => sum + v * (toMixed[i] as number), 0) / length;
  // 絵が背景をはさんで反対の明るさ（グレーの地の、黒い絵と白いふち）なら、混ぜた色ではない
  if (share <= 0) return null;
  const fits = toInner.every((v, i) => Math.abs(v * share - (toMixed[i] as number)) <= tolerance);
  return fits ? share : null;
}
