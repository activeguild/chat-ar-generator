/**
 * 背景と同じ色とみなす、赤・緑・青それぞれの差（決定 4）。JPEG は色を粗く記録し、絵の色が背景ににじむので広く取る
 */
const NEAR = { png: 24, jpeg: 32 };
/** 背景の色を選ぶときに、近い色をまとめる段の幅 */
const BIN = 16;
/** これより薄い画素は、元から透明とみなす */
const CLEAR = 16;
/** JPEG で、絵から離れて浮いた点をごみとみなす、背景との差と画素の数（決定 8） */
const DUST = { near: 48, pixels: 8 };
/** 混ざった色とみなす、計算した色との差。JPEG は縁で色がずれるので広く取る */
const BLEND = { png: 24, jpeg: 40 };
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
 * all が false なら、画像の縁につながっている所だけを透明にする。jpeg なら、記録で生じた
 * 色のずれと点も背景とみなす
 */
export function cutOut(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  { all, jpeg }: { all: boolean; jpeg: boolean },
): CutOutResult {
  const type = jpeg ? 'jpeg' : 'png';
  const near = NEAR[type];
  const border = borderPixels(width, height);
  const solid = border.filter((p) => alphaAt(data, p) >= CLEAR);
  if (solid.length * 2 < border.length) return 'clear';
  const back = commonColor(data, solid);
  const same = solid.filter((p) => distance(data, p, back) <= near);
  if (same.length * 2 < border.length) return 'mixed';

  const isBack = (p: number) => alphaAt(data, p) < CLEAR || distance(data, p, back) <= near;
  const depth = all
    ? everyBack(width * height, isBack)
    : connectedBack(border, width, height, isBack);
  if (jpeg) sweepDust(data, depth, width, height, back);
  if (depth.every((d) => d === GONE)) return 'empty';
  markEdges(depth, width, height);
  softenEdges(data, depth, width, height, back, near, BLEND[type]);
  for (let p = 0; p < depth.length; p++) if (depth[p] === GONE) data[p * 4 + 3] = 0;
  return 'done';
}

const alphaAt = (data: Uint8ClampedArray, p: number) => data[p * 4 + 3] as number;

const colorAt = (data: Uint8ClampedArray, p: number) =>
  [data[p * 4], data[p * 4 + 1], data[p * 4 + 2]] as Rgb;

/** 赤・緑・青の差のうち、いちばん大きいもの */
const gap = ([r, g, b]: Rgb, [r2, g2, b2]: Rgb) =>
  Math.max(Math.abs(r - r2), Math.abs(g - g2), Math.abs(b - b2));

/** gap と同じ。画素ごとに呼ぶので、配列を作らずに比べる */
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

/**
 * いちばん多い色。色を段ごとの組に分け、平均が段の幅の半分より離れていない組は 1 つに数える。
 * 背景の色が段の境目をまたいで揺れると、いくつもの組に割れ、縁に付いた 1 色の絵のほうが多く見えるため
 */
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
  const groups = [...bins.values()].map((bin) => ({ ...bin, color: average([bin]) }));
  const countOf = (list: typeof groups) => list.reduce((n, g) => n + g.count, 0);
  const merged = groups.map(({ color }) => groups.filter((g) => gap(g.color, color) <= BIN / 2));
  return average(merged.reduce((a, b) => (countOf(b) > countOf(a) ? b : a)));
}

function average(bins: { count: number; sum: Rgb }[]): Rgb {
  const count = bins.reduce((n, bin) => n + bin.count, 0);
  return [0, 1, 2].map(
    (i) => bins.reduce((n, bin) => n + (bin.sum[i] as number), 0) / count,
  ) as Rgb;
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

/** p のまわり（角を含む 1 画素と p）を順に見る */
function around(p: number, width: number, height: number, look: (q: number) => void): void {
  const x = p % width;
  const y = Math.floor(p / width);
  for (let v = Math.max(0, y - 1); v <= Math.min(height - 1, y + 1); v++) {
    for (let u = Math.max(0, x - 1); u <= Math.min(width - 1, x + 1); u++) {
      look(v * width + u);
    }
  }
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
      around(q, width, height, (r) => {
        if (depth[r] !== GONE) spot.add(r);
      });
    }
    if (dust) for (const q of spot) depth[q] = GONE;
  }
}

/** 残す所のうち、透明にする所に上下左右で接するものを EDGE にする。角だけで接する画素は、2 画素のふちの内側のことがある */
function markEdges(depth: Uint8Array, width: number, height: number): void {
  for (let p = 0; p < depth.length; p++) {
    if (depth[p] !== GONE) continue;
    around(p, width, height, (q) => {
      if (depth[q] === INNER && isBeside(p, q, width)) depth[q] = EDGE;
    });
  }
}

/** となり（角を含む）の p と q が、上下左右で接するか */
const isBeside = (p: number, q: number, width: number) =>
  Math.abs(q - p) === 1 || Math.abs(q - p) === width;

/**
 * p が、上下左右の透明にする所の、反対側のとなりと同じ色か。混ざった縁なら内側ほど絵の色に近づくので、
 * 同じ色が続いていれば、平らなふちや絵そのもの
 */
function isFlat(
  data: Uint8ClampedArray,
  depth: Uint8Array,
  p: number,
  width: number,
  height: number,
): boolean {
  const color = colorAt(data, p);
  const inside: number[] = [];
  around(p, width, height, (q) => {
    if (!isBeside(p, q, width) || depth[q] !== GONE) return;
    // 画像の左右の端では、反対側が前後の行になる
    const x = 2 * (p % width) - (q % width);
    const across = 2 * p - q;
    if (x >= 0 && x < width && depth[across] && alphaAt(data, across) >= CLEAR) inside.push(across);
  });
  return inside.length > 0 && inside.every((q) => distance(data, q, color) <= FLAT);
}

/** 縁の画素を、背景ととなりの絵の色が混ざった色とみなせるときに、混ざった割合だけ透かして絵の色に戻す（決定 6） */
function softenEdges(
  data: Uint8ClampedArray,
  depth: Uint8Array,
  width: number,
  height: number,
  back: Rgb,
  near: number,
  tolerance: number,
): void {
  // となりの画素を見て決めるので、全部を決め終わってから書きかえる
  const changes: { p: number; color: Rgb; alpha: number }[] = [];
  for (let p = 0; p < depth.length; p++) {
    if (depth[p] !== EDGE) continue;
    const own = distance(data, p, back);
    // 細い輪郭に囲まれた、背景と同じ色の所（R3）。透かすと消えてしまう
    if (own <= near || isFlat(data, depth, p, width, height)) continue;
    const others: { color: Rgb; far: number }[] = [];
    around(p, width, height, (q) => {
      const d = distance(data, q, back);
      // 元から透明な画素の色（多くは黒）は、絵の色ではない
      if (depth[q] === GONE || alphaAt(data, q) < CLEAR || d <= own) return;
      // 内側の画素を先に見る。縁どうしは、内側の無い細い線のときだけ使う
      others.push({ color: colorAt(data, q), far: depth[q] === INNER ? d + 256 : d });
    });
    others.sort((a, b) => b.far - a.far);
    const mixed = colorAt(data, p);
    const blend = others
      .map(({ color }) => ({ color, share: mixShare(mixed, color, back, tolerance) }))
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
