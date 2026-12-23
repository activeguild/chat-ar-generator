import { type ArConfig, isImageTracking } from '../ar/config';
import { type Ar360Config, hasFindOrder } from '../ar360/config';
import { stableJson, withoutImplicitNone } from '../ar360/editing';
import { resetsHeights } from '../ar360/layout';
import type { ImageTrackingConfig } from '../imageTracking/config';

type Fields = Record<string, unknown>;
type Names = Record<string, string>;

const MAX_CHANGES = 6;
const OTHER = 'ほかの設定';

/** 設定の項目の名前（docs/specs/chat-change-summary.md の表） */
const TOP_NAMES: Names = {
  title: 'タイトル',
  description: 'ページの説明',
  target: 'かざす画像',
  layout: '並べ方',
  ui: '体験中の UI',
};

const SECTION_NAMES: Record<string, Names> = {
  background: {
    type: '背景',
    sky: '空の色',
    stars: '星の数',
    celestial: '太陽・月・虹',
    celestialAzimuth: '太陽・月・虹',
    mountains: '山の色',
    ground: '地面の色',
    gridLine: '地面の色',
    clouds: '雲',
    water: '海',
    skyline: '街並み',
    file: '背景',
  },
  features: {
    findGame: '見つけるゲーム',
    findOrder: '見つけるゲーム',
    spatialAudio: '立体音響',
    fireworks: '花火',
    walking: '歩いて近づく',
    ambient: '周囲の演出',
    completion: 'クリアのメッセージ',
    tap: '押したときの演出',
    entrance: '登場のしかた',
  },
  lp: {
    background: 'LP の背景',
    textColor: 'LP の文字の色',
    buttonColor: 'LP のボタン',
    buttonTextColor: 'LP のボタン',
    buttonRadius: 'LP のボタン',
    font: 'LP の書体',
    align: 'LP の配置',
    verticalPosition: 'LP の配置',
    blocks: 'LP の文と部品',
  },
};

const OBJECT_NAMES: Names = {
  shape: '形',
  color: '色',
  label: 'ラベル',
  scale: '大きさ',
  rotation: '向き',
  place: '場所',
  spin: '動き',
  orbit: '動き',
  motion: '動き',
  glow: '光り方',
  decoy: 'はずれ',
};

const PART_NAMES: Names = {
  type: '種類',
  shape: '形',
  color: '色',
  textColor: '色',
  heading: '文',
  text: '文',
  lines: '文',
  label: '文',
  links: 'リンク',
  url: 'リンク',
  file: '素材',
  files: '素材',
  media: '素材',
  voice: '素材',
  fitImage: '場所',
  x: '場所',
  y: '場所',
  z: '場所',
  size: '大きさ',
  tilt: '向き',
  spin: '動き',
  orbit: '動き',
  loop: '動き',
  appear: '出し方',
  delay: '出し方',
  afterVideo: '出し方',
};

/** 色の項目の名前。文に「#facade」と書いたものを、色と取り違えないように名前で見分ける */
const COLOR_KEY = /color|^(top|middle|horizon|far|near|ground|gridLine|from|to)$/i;

/** 見た目が同じ書き方をそろえる。色の大文字・小文字は区別しない */
function plain(value: unknown, key = ''): unknown {
  if (typeof value === 'string') return COLOR_KEY.test(key) ? value.toUpperCase() : value;
  if (Array.isArray(value)) return value.map((item) => plain(item, key));
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, plain(item, name)]));
}

/** 太陽・月・虹を出さなければ、方角は見た目に出ない */
function plainBackground({ celestialAzimuth, ...rest }: Fields): Fields {
  return rest.celestial === 'none' ? rest : { ...rest, celestialAzimuth };
}

function plainConfig(config: ArConfig): Fields {
  const fields = plain(withoutImplicitNone(config)) as Fields;
  // 画像トラッキングの演出は「なし」もオブジェクトで書く
  const { tap, ...features } = fields.features as { tap?: { type?: unknown } };
  return {
    ...fields,
    features: tap?.type === 'none' ? features : { ...features, tap },
    ...('background' in fields && { background: plainBackground(fields.background as Fields) }),
  };
}

/** 値の違う項目。片方にしか無い項目も数える */
function differing(before: Fields, after: Fields): string[] {
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  return keys.filter((key) => stableJson(before[key]) !== stableJson(after[key]));
}

/** 物の場所のうち比べるもの。並べ方の種類が変わったときは、高さが引き継がれる変え方なら高さだけを比べる */
function comparedPlace(from: Ar360Config, to: Ar360Config): 'all' | 'height' | 'none' {
  const types = [from.layout.type, to.layout.type] as const;
  if (types[0] === types[1]) return 'all';
  return types.includes('manual') || resetsHeights(...types) ? 'none' : 'height';
}

/** 省いた項目に既定の値を入れてそろえる */
function objectFields(
  { objects, layout }: Ar360Config,
  compared: ReturnType<typeof comparedPlace>,
): Fields[] {
  // らせん・ばらばらは、省いた高さが 0 ではなく並べ方で決まる
  const fromLayout = layout.type === 'spiral' || layout.type === 'scatter';
  const autoHeight = compared === 'all' && fromLayout ? 'auto' : 0;
  const usesAzimuth = compared === 'all' && layout.type === 'manual';
  return objects.map(
    ({
      azimuth,
      distance,
      height = autoHeight,
      scale = 1,
      spin = true,
      rotation = { x: 0, y: 0, z: 0 },
      ...rest
    }) => ({
      ...rest,
      scale,
      spin,
      rotation,
      // 方角と距離は「個別に指定」のときだけ使われる
      place: compared !== 'none' && [height, ...(usesAzimuth ? [azimuth, distance] : [])],
    }),
  );
}

/** 部品の項目。動画を画像に重ねたとき・ナレーションの置き場所と、3D の形の傾きは使われないので、比べない */
function partFields({ parts }: ImageTrackingConfig): Fields[] {
  return parts.map((part) => {
    const { delay = 0, afterVideo = false, x, y, z, size, tilt, appear, ...rest } = part;
    const fields = { ...rest, delay, afterVideo };
    if (part.type === 'narration') return fields;
    if (part.type === 'video' && part.fitImage) return { ...fields, appear };
    const placed = { ...fields, appear, x, y, z, size };
    return part.type === 'shape' ? placed : { ...placed, tilt };
  });
}

/** 前（i 番目）と後（j 番目）の、同じとみなす物・部品 */
type Pair = { i: number; j: number; from: Fields; to: Fields };

/**
 * 並びの順を保ったまま対応する、同じものの組（「i,j」）のいちばん長い並び。
 * 同じものが何個もあるとき、順番を保つ組を先に決めないと、足しただけで入れ替わったように見える
 */
function keptInOrder(before: Fields[], after: Fields[]): Set<string> {
  const to = after.map(stableJson);
  // runs[j] は、before の後ろから見た今の位置と after の j 番目から先での、いちばん長い並び
  let runs: string[][] = [...to.map(() => []), []];
  for (const [i, item] of [...before.entries()].reverse()) {
    const same = stableJson(item);
    const next: string[][] = [...to.map(() => []), []];
    for (const [j, other] of [...to.entries()].reverse()) {
      const [skipFrom, skipTo] = [runs[j], next[j + 1]] as [string[], string[]];
      const longer = skipFrom.length >= skipTo.length ? skipFrom : skipTo;
      next[j] = other === same ? [`${i},${j}`, ...(runs[j + 1] as string[])] : longer;
    }
    runs = next;
  }
  return new Set(runs[0]);
}

/** 中身も置き方も同じものの組。順番を保つものを先に決め、残りは並びの近いものから組にする */
function identicalPairs(before: Fields[], after: Fields[]): Pair[] {
  const kept = keptInOrder(before, after);
  const candidates = before.flatMap((from, i) =>
    after.flatMap((to, j) => (differing(from, to).length === 0 ? [{ i, j, from, to }] : [])),
  );
  const cost = ({ i, j }: Pair) => (kept.has(`${i},${j}`) ? -1 : Math.abs(i - j));
  candidates.sort((a, b) => cost(a) - cost(b));
  const paired = { before: new Set<number>(), after: new Set<number>() };
  return candidates.filter(({ i, j }) => {
    if (paired.before.has(i) || paired.after.has(j)) return false;
    paired.before.add(i);
    paired.after.add(j);
    return true;
  });
}

/** 変わった項目の名前。種類が違えば持つ項目も違うので、種類だけを出す */
function changedNames(names: Names, from: Fields, to: Fields): string[] {
  const keys = differing(from, to);
  const shown = keys.includes('type') ? ['type'] : keys;
  return [...new Set(shown.map((key) => names[key] ?? OTHER))].sort();
}

/** 違う項目の数。場所は 1 回動かすだけで x・y・z が変わるので、合わせて 1 つと数える */
const differences = (from: Fields, to: Fields) =>
  new Set(differing(from, to).map((key) => (['x', 'y', 'z'].includes(key) ? 'place' : key))).size;

/** 種類が違う・片方が無い組の違いの数。項目の数より多くして、同じ種類どうしの組を優先する */
const UNRELATED = 1000;

/** 前の 1 つと後の 1 つの、違う項目の数と、出る名前 */
type Cell = { cost: number; shown: string[] };

/** 違いの合計が同じ組み方の中での選び方。どちらも、全部を足しても違い 1 つより小さい重みにする */
const NAME_WEIGHT = 1e-2;
const ORDER_WEIGHT = 1e-7;

const at = (table: number[][], row: number, column: number) =>
  (table[row] as number[])[column] as number;

/**
 * 違いの合計がいちばん少なくなる組み方。[前の番号] が後の番号。
 * 前を 1 つずつ足し、そのたびに、相手を譲り合う道（足したものが B の相手を取り、B は空いた相手へ移るなど）の
 * うち、いちばん違いの増えないものを選ぶ
 */
function cheapestMatching(costs: number[][]): number[] {
  const cost = (row: number, column: number) => at(costs, row, column);
  const owners = new Map<number, number>();
  for (const added of costs.keys()) {
    const routes = [...costs.keys()].map((column) => ({
      sum: cost(added, column),
      path: [column],
    }));
    let improved = true;
    while (improved) {
      improved = false;
      for (const [taken, owner] of owners) {
        const { sum, path } = routes[taken] as (typeof routes)[number];
        for (const [column, route] of routes.entries()) {
          const next = sum - cost(owner, taken) + cost(owner, column);
          // 小数の誤差だけの差で回り続けないようにする
          if (next < route.sum - 1e-9) {
            routes[column] = { sum: next, path: [...path, column] };
            improved = true;
          }
        }
      }
    }
    const free = routes.filter((_, column) => !owners.has(column));
    const { path } = free.reduce((a, b) => (b.sum < a.sum ? b : a));
    let mover = added;
    for (const column of path) {
      const displaced = owners.get(column);
      owners.set(column, mover);
      mover = displaced ?? mover;
    }
  }
  return [...owners].sort(([, a], [, b]) => a - b).map(([column]) => column);
}

/**
 * 違いの合計が同じまま、相手を譲り合えるものどうしのまとまり。
 * 組み替えは輪になる（A が B の、B が C の、C が A の相手を取る）ので、違いが増えずに 1 周できる道を最短路で探す
 */
function interchangeable(costs: number[][], matching: number[]): number[][] {
  // [a][b] は、a が b の相手を取ったときに増える違いの数。いちばん少ない組み方からなので、1 周しても減らない
  const extra = matching.map((own, a) =>
    matching.map((column) => at(costs, a, column) - at(costs, a, own)),
  );
  const rows = [...matching.keys()];
  const paths = rows.reduce(
    (now, via) =>
      now.map((row, a) =>
        row.map((length, b) => Math.min(length, at(now, a, via) + at(now, via, b))),
      ),
    extra,
  );
  const groups = rows.map((a) => rows.filter((b) => at(paths, a, b) + at(paths, b, a) === 0));
  return groups.filter((group, a) => group[0] === a);
}

/** 違いの合計が同じ、どの組み方でも、出る名前とその数が同じか */
function sameNames(cells: Cell[][]): boolean {
  const names = new Set(cells.flat().flatMap(({ shown }) => shown));
  return [...names].every((name) => {
    // その名前がいちばん少ない組み方と、いちばん多い組み方を比べる
    const [fewest, most] = [NAME_WEIGHT, -NAME_WEIGHT].map((weight) => {
      const costs = cells.map((row) =>
        row.map(({ cost, shown }) => cost + (shown.includes(name) ? weight : 0)),
      );
      return cheapestMatching(costs).filter((column, row) =>
        (cells[row] as Cell[])[column]?.shown.includes(name),
      ).length;
    });
    return fewest === most;
  });
}

/**
 * 変わったものの組。sure は出る名前と数が確かなもの、doubt は決められないもの。followed は並び順を比べてよいもの
 * （足した・減ったものや種類を変えたものと見分けられない組は、元からあったものの順番が分からないので入れない）
 */
type Matched = { sure: Pair[]; doubt: Pair[]; followed: Pair[] };

/**
 * 変わったものを、違いの合計がいちばん少なくなるように組にする（合計が同じなら、書いた順に近いほう）。
 * どれがどれに当たるかは設定に書かれていないので、合計が同じ別の組み方で答えが変わるものは決めつけず、doubt に入れる
 */
function changedPairs(names: Names, before: Fields[], after: Fields[], identical: Pair[]): Matched {
  const used = { i: new Set(identical.map(({ i }) => i)), j: new Set(identical.map(({ j }) => j)) };
  const from = before.flatMap((item, i) => (used.i.has(i) ? [] : [{ i, item }]));
  const to = after.flatMap((item, j) => (used.j.has(j) ? [] : [{ j, item }]));
  // 数が違うときは、足りない側の番号を「相手が無い」とみなす
  const size = [...Array(Math.max(from.length, to.length)).keys()];
  const table = <T>(cell: (a: (typeof from)[number], b: (typeof to)[number]) => T, none: T) =>
    size.map((row) =>
      size.map((column) => {
        const [a, b] = [from[row], to[column]];
        return a && b ? cell(a, b) : none;
      }),
    );
  const cells = table<Cell>(
    (a, b) => ({
      cost: a.item.type === b.item.type ? differences(a.item, b.item) : UNRELATED,
      shown: changedNames(names, a.item, b.item),
    }),
    { cost: UNRELATED, shown: [] },
  );
  const drift = table(({ i }, { j }) => (i - j) ** 2 * ORDER_WEIGHT, 0);
  const costs = cells.map((row) => row.map(({ cost }) => cost));
  const matching = cheapestMatching(
    costs.map((row, a) => row.map((cost, column) => cost + at(drift, a, column))),
  );
  const result: Matched = { sure: [], doubt: [], followed: [] };
  for (const group of interchangeable(costs, matching)) {
    const columns = group.map((row) => matching[row] as number);
    const inGroup = group.map((row) =>
      columns.map((column) => (cells[row] as Cell[])[column] as Cell),
    );
    const pairs = group.flatMap((row, k) => {
      const [a, b] = [from[row], to[columns[k] as number]];
      return a && b ? [{ i: a.i, j: b.j, from: a.item, to: b.item }] : [];
    });
    result[sameNames(inGroup) ? 'sure' : 'doubt'].push(...pairs);
    const isComplete = group.every((_, k) => ((inGroup[k] as Cell[])[k] as Cell).cost < UNRELATED);
    if (isComplete) result.followed.push(...pairs);
  }
  return result;
}

/**
 * 並び順の意味。place = 場所が決まる（円・らせんなど）、sequence = 見つける順番が決まる、
 * overlap = 重なったときの前後が決まる、none = 無い
 */
type Order = 'place' | 'sequence' | 'overlap' | 'none';

/** 部品の置き場所。大きさは幅で、高さは幅の 2 倍までとみなす（中身で決まり、設定からは分からない） */
type Area = { x: number; y: number; z?: number; size: number; orbit?: string };

/** 同じ奥行きで重なりうるか。周りを回るものは、どこかで重なるとみなす */
function mayOverlap(a: Area, b: Area): boolean {
  // 置き場所の無い部品（声と、いつもいちばん後ろに描かれる、画像に重ねた動画）は、重なり方が変わらない
  if (a.z === undefined || a.z !== b.z) return false;
  if (a.orbit !== undefined || b.orbit !== undefined) return true;
  const reach = (a.size + b.size) / 2;
  return Math.abs(a.x - b.x) < reach && Math.abs(a.y - b.y) < reach * 2;
}

/** 前後が入れ替わって、見た目が変わる組があるか */
function reordered(pairs: Pair[], order: Order): boolean {
  if (order === 'none') return false;
  const visible = (a: Fields, b: Fields) =>
    differing(a, b).length > 0 && (order !== 'overlap' || mayOverlap(a as Area, b as Area));
  return pairs.some((a) => pairs.some((b) => a.i < b.i && a.j > b.j && visible(a.to, b.to)));
}

function itemChanges(
  noun: string,
  names: Names,
  before: Fields[],
  after: Fields[],
  order: Order,
): string[] {
  const identical = identicalPairs(before, after);
  // 並び順で場所が決まる物は、数が同じなら位置ごとに比べる
  const byPlace = order === 'place';
  const { sure, doubt, followed } = byPlace
    ? { sure: [], doubt: [], followed: [] }
    : changedPairs(names, before, after, identical);
  const moved = reordered([...identical, ...followed], order) ? [`${noun}の順番`] : [];
  if (before.length !== after.length) {
    const changed = Math.min(before.length, after.length) - identical.length;
    return [
      `${noun}の数（${before.length} 個 → ${after.length} 個）`,
      ...(changed > 0 ? [`ほかの${noun}の設定（${changed} 個）`] : []),
      ...moved,
    ];
  }
  const shown = byPlace
    ? before.flatMap((from, i) => changedNames(names, from, after[i] as Fields))
    : sure.flatMap(({ from, to }) => changedNames(names, from, to));
  // 名前の表の順に並べる（変わった物の順番で、並びが変わらないように）
  const changes = [...new Set([...Object.values(names), OTHER])].flatMap((name) => {
    const count = shown.filter((other) => other === name).length;
    return count === 0 ? [] : [`${noun}の${name}（${count} 個）`];
  });
  if (byPlace) return changes;
  return [
    ...changes,
    ...(doubt.length > 0 ? [`${noun}の設定（${doubt.length} 個）`] : []),
    ...moved,
  ];
}

function sectionChanges(names: Names, before: Fields, after: Fields): string[] {
  const keys = differing(before, after);
  // 背景の種類（自動生成と画像）が違えば持つ項目も違うので、「背景」だけを出す
  const shown = keys.includes('type') ? ['type'] : keys;
  return shown.map((key) => names[key] ?? OTHER);
}

/**
 * 前の設定から変わった所の名前（docs/specs/chat-change-summary.md）。変わっていなければ空。
 * 書き方が違うだけで見た目が同じもの（既定の値・「なし」）は数えない
 */
export function changeSummary(before: ArConfig, after: ArConfig): string[] {
  if (isImageTracking(before) !== isImageTracking(after)) return ['AR の種類'];
  const prev = plainConfig(before);
  const next = plainConfig(after);
  const changes = differing(prev, next).flatMap((key) => {
    // どちらも見た目には出ない（種類は上で見た。プリセットは設定の出発点の名前）
    if (key === 'arType' || key === 'preset') return [];
    if (key === 'parts') {
      const [from, to] = [prev, next] as unknown as [ImageTrackingConfig, ImageTrackingConfig];
      return itemChanges('部品', PART_NAMES, partFields(from), partFields(to), 'overlap');
    }
    if (key === 'objects') {
      const [from, to] = [prev, next] as unknown as [Ar360Config, Ar360Config];
      const compared = comparedPlace(from, to);
      const inSequence = hasFindOrder(from) && hasFindOrder(to) ? 'sequence' : 'none';
      return itemChanges(
        '物',
        OBJECT_NAMES,
        objectFields(from, compared),
        objectFields(to, compared),
        // 「個別に指定」のほかは、並び順で場所が決まる。並べ方の種類も変わったなら、場所の違いは「並べ方」で伝わる
        compared === 'all' && to.layout.type !== 'manual' ? 'place' : inSequence,
      );
    }
    const section = SECTION_NAMES[key];
    if (section) return sectionChanges(section, prev[key] as Fields, next[key] as Fields);
    return [TOP_NAMES[key] ?? OTHER];
  });
  const names = [...new Set(changes)];
  const rest = names.length - MAX_CHANGES;
  return rest > 0 ? [...names.slice(0, MAX_CHANGES), `ほか ${rest} 件`] : names;
}
