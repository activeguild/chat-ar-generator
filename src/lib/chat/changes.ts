import { type ArConfig, isImageTracking } from '../ar/config';
import { type Ar360Config, HEX_COLOR } from '../ar360/config';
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

/** 見た目が同じ書き方をそろえる。色の大文字・小文字は区別しない */
function plain(value: unknown): unknown {
  if (typeof value === 'string') return HEX_COLOR.test(value) ? value.toUpperCase() : value;
  if (Array.isArray(value)) return value.map(plain);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, plain(item)]));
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

/** 置き方の項目。残りの項目は、物・部品の中身 */
const POSE = new Set(['x', 'y', 'z', 'size', 'tilt', 'place', 'scale', 'rotation']);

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

/** 変わったもののうち、前（from）と後（to）の対応。減った・増えただけのものは片方が無い */
type Match = { from?: { i: number; item: Fields }; to?: { j: number; item: Fields } };

/** 中身の違いの数と、置き方の違いの数 */
type Cost = { content: number; pose: number };

/** 種類が違う・片方が無いときの違いの数。中身の項目より多くして、同じ種類どうしの組を優先する */
const UNRELATED: Cost = { content: 1000, pose: 0 };

function costOf(from: Match['from'], to: Match['to']): Cost {
  if (!from || !to || from.item.type !== to.item.type) return UNRELATED;
  const keys = differing(from.item, to.item);
  const pose = keys.filter((key) => POSE.has(key)).length;
  return { content: keys.length - pose, pose };
}

/** 置き方は 1 回動かすだけでいくつもの項目が変わるので、合わせて 1 つと数える */
const total = ({ content, pose }: Cost) => content + Math.min(pose, 1);

/** 組み替えたほうが、違いが少なくなるか */
function hasBetterMatch(matches: Match[]): boolean {
  const costs = matches.map(({ from }) => matches.map(({ to }) => costOf(from, to)));
  const cost = (a: number, b: number) => (costs[a] as Cost[])[b] as Cost;
  const indexes = [...matches.keys()];
  // 中身の違いが同じなら、動かした項目の少ないほうを選ぶ
  const movesLess = indexes.some((a) =>
    indexes.some((b) => {
      const [now, swapped] = [
        [cost(a, a), cost(b, b)],
        [cost(a, b), cost(b, a)],
      ].map((pair) => ({
        content: pair.reduce((sum, { content }) => sum + content, 0),
        pose: pair.reduce((sum, { pose }) => sum + pose, 0),
      })) as [Cost, Cost];
      return now.content === swapped.content && swapped.pose < now.pose;
    }),
  );
  // 3 つ以上を順に組み替える場合も見る（1 周して違いが減る道があるかを、最短路で調べる）
  const saved = indexes.map((a) => indexes.map((b) => total(cost(a, b)) - total(cost(a, a))));
  for (const via of indexes) {
    for (const row of saved) {
      const toVia = row[via] as number;
      for (const b of indexes) {
        row[b] = Math.min(row[b] as number, toVia + ((saved[via] as number[])[b] as number));
      }
    }
  }
  return movesLess || indexes.some((a) => ((saved[a] as number[])[a] as number) < 0);
}

/**
 * 変わったものを、書いた順に同じ種類どうしで組にする。どれがどれに当たるかは設定に書かれていないので、
 * ほかの組み方のほうが違いが少ないとき（書く順番も変わったときなど）は決めつけず、null を返す
 */
function changedPairs(before: Fields[], after: Fields[], identical: Pair[]): Pair[] | null {
  const used = { i: new Set(identical.map(({ i }) => i)), j: new Set(identical.map(({ j }) => j)) };
  const to = after.flatMap((item, j) => (used.j.has(j) ? [] : [{ j, item }]));
  const matches: Match[] = before
    .flatMap((item, i) => (used.i.has(i) ? [] : [{ i, item }]))
    .map((from) => {
      const index = to.findIndex(({ item }) => item.type === from.item.type);
      return index < 0
        ? { from }
        : { from, to: to.splice(index, 1)[0] as { j: number; item: Fields } };
    });
  // 種類の違うものどうしは「種類」としか出さないので、どう組んでも同じ
  for (const match of matches) match.to ??= to.shift();
  matches.push(...to.map((rest) => ({ to: rest })));
  if (hasBetterMatch(matches)) return null;
  return matches.flatMap(({ from, to }) =>
    from && to ? [{ i: from.i, j: to.j, from: from.item, to: to.item }] : [],
  );
}

/** 並び順の意味。place = 場所が決まる（円・らせんなど）、overlap = 重なったときの前後が決まる、none = 無い */
type Order = 'place' | 'overlap' | 'none';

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
    differing(a, b).length > 0 && (order === 'place' || mayOverlap(a as Area, b as Area));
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
  const matched = byPlace ? [] : changedPairs(before, after, identical);
  const followed = (matched ?? []).filter(({ from, to }) => from.type === to.type);
  const moved = reordered([...identical, ...followed], order) ? [`${noun}の順番`] : [];
  if (before.length !== after.length) {
    const changed = Math.min(before.length, after.length) - identical.length;
    return [
      `${noun}の数（${before.length} 個 → ${after.length} 個）`,
      ...(changed > 0 ? [`ほかの${noun}の設定（${changed} 個）`] : []),
      ...moved,
    ];
  }
  if (matched === null) {
    return [`${noun}の設定（${before.length - identical.length} 個）`, ...moved];
  }
  const pairs = byPlace ? before.map((from, i) => ({ from, to: after[i] as Fields })) : matched;
  const counts = new Map<string, number>();
  for (const { from, to } of pairs) {
    const keys = differing(from, to);
    // 種類が違えば持つ項目も違うので、種類だけを出す
    const shown = keys.includes('type') ? ['type'] : keys;
    for (const name of new Set(shown.map((key) => names[key] ?? OTHER))) {
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }
  // 名前の表の順に並べる（変わった物の順番で、並びが変わらないように）
  const changes = [...new Set([...Object.values(names), OTHER])].flatMap((name) => {
    const count = counts.get(name);
    return count === undefined ? [] : [`${noun}の${name}（${count} 個）`];
  });
  return byPlace ? changes : [...changes, ...moved];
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
      return itemChanges(
        '物',
        OBJECT_NAMES,
        objectFields(from, compared),
        objectFields(to, compared),
        // 「個別に指定」のほかは、並び順で場所が決まる。並べ方の種類も変わったなら、場所の違いは「並べ方」で伝わる
        compared === 'all' && to.layout.type !== 'manual' ? 'place' : 'none',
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
