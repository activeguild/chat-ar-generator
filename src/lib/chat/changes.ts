import { type ArConfig, isImageTracking } from '../ar/config';
import type { Ar360Config } from '../ar360/config';
import { withoutImplicitNone } from '../ar360/editing';
import type { ImageTrackingConfig } from '../imageTracking/config';
import { differing } from './edit';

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

/** 省いた項目に既定の値を入れてそろえる。場所は、並べ方の種類が同じときだけ比べる */
function objectFields({ objects, layout }: Ar360Config, comparesPlace: boolean): Fields[] {
  // らせん・ばらばらは、省いた高さが 0 ではなく並べ方で決まる
  const autoHeight = layout.type === 'spiral' || layout.type === 'scatter' ? 'auto' : 0;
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
      place: comparesPlace && [height, ...(layout.type === 'manual' ? [azimuth, distance] : [])],
    }),
  );
}

const partFields = ({ parts }: ImageTrackingConfig): Fields[] =>
  parts.map(({ delay = 0, afterVideo = false, ...rest }) => ({ ...rest, delay, afterVideo }));

/** 前にも後にも同じものがある数（同じものが 2 つあれば 2 つと数える） */
function keptCount(before: Fields[], after: Fields[]): number {
  const rest = [...after];
  return before.filter((item) => {
    const index = rest.findIndex((other) => differing(item, other).length === 0);
    if (index >= 0) rest.splice(index, 1);
    return index >= 0;
  }).length;
}

function itemChanges(noun: string, names: Names, before: Fields[], after: Fields[]): string[] {
  if (before.length !== after.length) {
    const changed = Math.min(before.length, after.length) - keptCount(before, after);
    return [
      `${noun}の数（${before.length} 個 → ${after.length} 個）`,
      ...(changed > 0 ? [`ほかの${noun}の設定（${changed} 個）`] : []),
    ];
  }
  const counts = new Map<string, number>();
  before.forEach((item, i) => {
    const keys = differing(item, after[i] as Fields);
    // 種類が違えば持つ項目も違うので、種類だけを出す
    const shown = keys.includes('type') ? ['type'] : keys;
    for (const name of new Set(shown.map((key) => names[key] ?? OTHER))) {
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  });
  // 名前の表の順に並べる（変わった物の順番で、並びが変わらないように）
  return [...new Set([...Object.values(names), OTHER])].flatMap((name) => {
    const count = counts.get(name);
    return count === undefined ? [] : [`${noun}の${name}（${count} 個）`];
  });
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
  const items = (): string[] => {
    if (isImageTracking(before) || isImageTracking(after)) {
      return itemChanges(
        '部品',
        PART_NAMES,
        partFields(before as ImageTrackingConfig),
        partFields(after as ImageTrackingConfig),
      );
    }
    const comparesPlace = before.layout.type === after.layout.type;
    return itemChanges(
      '物',
      OBJECT_NAMES,
      objectFields(withoutImplicitNone(before) as Ar360Config, comparesPlace),
      objectFields(withoutImplicitNone(after) as Ar360Config, comparesPlace),
    );
  };
  const prev = withoutImplicitNone(before) as Fields;
  const next = withoutImplicitNone(after) as Fields;
  const changes = differing(prev, next).flatMap((key) => {
    // どちらも見た目には出ない（種類は上で見た。プリセットは設定の出発点の名前）
    if (key === 'arType' || key === 'preset') return [];
    if (key === 'objects' || key === 'parts') return items();
    const section = SECTION_NAMES[key];
    if (section) return sectionChanges(section, prev[key] as Fields, next[key] as Fields);
    return [TOP_NAMES[key] ?? OTHER];
  });
  const names = [...new Set(changes)];
  const rest = names.length - MAX_CHANGES;
  return rest > 0 ? [...names.slice(0, MAX_CHANGES), `ほか ${rest} 件`] : names;
}
