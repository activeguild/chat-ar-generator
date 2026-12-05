import type { UploadedImage } from '../projects/types';
import { type Ar360Config, type LpBlock, parseAr360Config } from './config';
import { checkImages, LP_IMAGE_LIMITS, withinLimits } from './images';
import { placeObjects } from './layout';

export const MAX_OBJECTS = 12;
export const MAX_BLOCKS = 12;
const DEFAULT_DISTANCE = 5;

type LayoutType = Ar360Config['layout']['type'];
type ObjectSpec = Ar360Config['objects'][number];

/** 方角を 0.1 度に丸める（360 に丸まったら 0） */
const roundAzimuth = (deg: number) => (Math.round(deg * 10) / 10) % 360;

const MIN_DISTANCE = 1;
const MAX_DISTANCE = 20;

/**
 * いま見えている位置のまま、並べ方を「個別に指定」にする。
 * 「ばらばら」は距離の 0.6〜1.4 倍に置くので、「個別に指定」の範囲（1〜20 m）へ詰める
 */
export function toManual(config: Ar360Config): Ar360Config {
  if (config.layout.type === 'manual') return config;
  const placements = placeObjects(config.objects, config.layout);
  return {
    ...config,
    layout: { type: 'manual' },
    objects: config.objects.map((object, i) => {
      const place = placements[i] as (typeof placements)[number];
      return {
        ...object,
        azimuth: roundAzimuth(place.azimuth),
        distance: Math.min(MAX_DISTANCE, Math.max(MIN_DISTANCE, place.distance)),
        height: place.height,
      };
    }),
  };
}

/** 3D のプレビューでドラッグしたオブジェクトを動かす（型の並べ方なら、先に「個別に指定」にする） */
export function moveObject(
  config: Ar360Config,
  index: number,
  azimuth: number,
  height: number,
): Ar360Config {
  const manual = toManual(config);
  return {
    ...manual,
    objects: manual.objects.map((o, i) =>
      i === index ? { ...o, azimuth: roundAzimuth(azimuth), height } : o,
    ),
  };
}

function currentDistance(config: Ar360Config): number {
  if (config.layout.type !== 'manual') return config.layout.distance;
  return config.objects[0]?.distance ?? DEFAULT_DISTANCE;
}

/** 並べ方の型を選び直す。型へ戻すときは、オブジェクトごとの方角・距離を消す（型では書けないため） */
export function setLayoutType(config: Ar360Config, type: LayoutType): Ar360Config {
  if (type === 'manual') return toManual(config);
  const distance = currentDistance(config);
  const layouts: Record<Exclude<LayoutType, 'manual'>, Ar360Config['layout']> = {
    ring: { type: 'ring', distance },
    arc: { type: 'arc', distance, width: 120 },
    front: { type: 'front', distance },
    scatter: { type: 'scatter', distance, seed: 1 },
  };
  return {
    ...config,
    layout: layouts[type],
    objects: config.objects.map(({ azimuth: _a, distance: _d, ...rest }) => rest),
  };
}

/**
 * オブジェクトを正面（方角 0・高さ 0）に足す。型の並べ方なら、先に見えている位置のまま「個別に指定」にする
 * （型のまま足すと全体が並べ直され、置いてある物が動く）。距離は選んでいる物（無ければ 1 つ目）と同じ
 */
export function addObject(config: Ar360Config, selected: number | null = null): Ar360Config {
  if (config.objects.length >= MAX_OBJECTS) return config;
  const manual = toManual(config);
  const near = (selected === null ? undefined : manual.objects[selected]) ?? manual.objects[0];
  const object: ObjectSpec = {
    shape: 'sphere',
    color: '#F2A541',
    label: '',
    azimuth: 0,
    distance: near?.distance ?? DEFAULT_DISTANCE,
    height: 0,
  };
  return { ...manual, objects: [...manual.objects, object] };
}

export function removeObject(config: Ar360Config, index: number): Ar360Config {
  if (config.objects.length <= 1) return config;
  return { ...config, objects: config.objects.filter((_, i) => i !== index) };
}

/** 足せる部品の種類（開始ボタンはちょうど 1 つなので足さない） */
export type NewBlockType = Exclude<LpBlock['type'], 'button'>;

/** 新しい部品。画像とロゴは LP の上限に収まる最新のアップロードで作り、無ければ null */
export function newBlock(type: NewBlockType, uploads: UploadedImage[]): LpBlock | null {
  switch (type) {
    case 'heading':
      return { type, text: '見出し', size: 'medium' };
    case 'text':
      return { type, text: '文' };
    case 'list':
      return { type, items: ['項目'] };
    case 'howTo':
      return { type };
    case 'spacer':
      return { type, size: 'medium' };
    case 'image':
    case 'logo': {
      const image = uploads.findLast((u) => withinLimits(u, LP_IMAGE_LIMITS));
      if (image === undefined) return null;
      return type === 'image'
        ? { type, file: image.file, width: 'medium', rounded: false, alt: '' }
        : { type, file: image.file, alt: '' };
    }
  }
}

function withBlocks(config: Ar360Config, blocks: LpBlock[]): Ar360Config {
  return { ...config, lp: { ...config.lp, blocks } };
}

/** 部品を開始ボタンの前（ボタンが無ければ最後）に足す */
export function addBlock(config: Ar360Config, block: LpBlock): Ar360Config {
  const { blocks } = config.lp;
  if (blocks.length >= MAX_BLOCKS) return config;
  const button = blocks.findIndex((b) => b.type === 'button');
  const at = button === -1 ? blocks.length : button;
  return withBlocks(config, [...blocks.slice(0, at), block, ...blocks.slice(at)]);
}

export function moveBlock(config: Ar360Config, from: number, to: number): Ar360Config {
  const blocks = [...config.lp.blocks];
  if (to < 0 || to >= blocks.length) return config;
  const [moved] = blocks.splice(from, 1);
  blocks.splice(to, 0, moved as LpBlock);
  return withBlocks(config, blocks);
}

/** 部品を消す。開始ボタン（体験を始められなくなる）と、最後の 1 つは消さない */
export function removeBlock(config: Ar360Config, index: number): Ar360Config {
  const { blocks } = config.lp;
  if (blocks.length <= 1 || blocks[index]?.type === 'button') return config;
  return withBlocks(
    config,
    blocks.filter((_, i) => i !== index),
  );
}

/** 編集中の設定の誤り（「項目: 理由」の形、画像の誤りは文のまま）。無ければ空 */
export function draftErrors(config: Ar360Config, uploads: UploadedImage[]): string[] {
  const parsed = parseAr360Config(config);
  if (!parsed.ok) return parsed.errors;
  return checkImages(parsed.config, uploads);
}

/** path の項目（exact でなければ、その下の項目も）の誤りの理由だけを返す */
export function errorsFor(errors: string[], path: string, exact = false): string[] {
  return errors.flatMap((error) => {
    const at = error.indexOf(': ');
    const key = error.slice(0, at);
    if (key !== path && (exact || !key.startsWith(`${path}.`))) return [];
    return [error.slice(at + 2)];
  });
}

type Background = Ar360Config['background'];
type LpBackground = Ar360Config['lp']['background'];

/** 自動生成の背景へ切り替えたときの既定（夜空と山並み） */
export const DEFAULT_SKY: Extract<Background, { type: 'procedural' }> = {
  type: 'procedural',
  sky: { top: '#0B1026', middle: '#1B2A4A', horizon: '#3A506B' },
  stars: 300,
  celestial: 'moon',
  celestialAzimuth: 0,
  mountains: { far: '#2A3550', near: '#141B2D' },
  ground: '#0E1320',
  gridLine: '#2E6BE5',
};

/**
 * 360 度背景の種類を切り替える。前の設定（original）が同じ種類ならそれに戻し、
 * 画像はいちばん新しいアップロードを使う（無ければ切り替えられないので null）
 */
export function switchBackground(
  config: Ar360Config,
  type: Background['type'],
  uploads: UploadedImage[],
  original: Background | null,
): Ar360Config | null {
  if (config.background.type === type) return config;
  if (type === 'procedural') {
    return { ...config, background: original?.type === 'procedural' ? original : DEFAULT_SKY };
  }
  if (original?.type === 'image') return { ...config, background: original };
  const image = uploads.at(-1);
  if (image === undefined) return null;
  return { ...config, background: { type: 'image', file: image.file } };
}

/** LP の背景の種類を切り替える。画像は LP の上限に収まる最新のアップロードを使う（無ければ null） */
export function switchLpBackground(
  config: Ar360Config,
  type: LpBackground['type'],
  uploads: UploadedImage[],
): Ar360Config | null {
  if (config.lp.background.type === type) return config;
  const backgrounds: Record<Exclude<LpBackground['type'], 'image'>, LpBackground> = {
    solid: { type: 'solid', color: '#FBF7EF' },
    gradient: { type: 'gradient', from: '#14213D', to: '#3A506B' },
    blurredPanorama: { type: 'blurredPanorama' },
  };
  let background: LpBackground;
  if (type === 'image') {
    const image = uploads.findLast((u) => withinLimits(u, LP_IMAGE_LIMITS));
    if (image === undefined) return null;
    background = { type: 'image', file: image.file, dim: 0.3 };
  } else {
    background = backgrounds[type];
  }
  return { ...config, lp: { ...config.lp, background } };
}

/** キーの順に関わらず同じ値か（編集で項目を書き足すと、キーの並びが保存した設定と変わる） */
export function sameConfig(a: unknown, b: unknown): boolean {
  return stableJson(a) === stableJson(b);
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([x], [y]) => (x < y ? -1 : 1));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'undefined';
}
