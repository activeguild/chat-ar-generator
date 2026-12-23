import { type ArConfig, isImageTracking, parseArConfig } from '../ar/config';
import { partAssetErrors } from '../imageTracking/assets';
import type { UploadedImage, UploadedMedia } from '../projects/types';
import { type Ar360Config, HEX_COLOR, type Lp, type LpBlock } from './config';
import { checkImages, LP_IMAGE_LIMITS, withinLimits } from './images';
import { placeObjects, resetsHeights, withoutHeights } from './layout';

export const MAX_OBJECTS = 12;
export const MAX_BLOCKS = 12;
const DEFAULT_DISTANCE = 5;

type LayoutType = Ar360Config['layout']['type'];
type ObjectSpec = Ar360Config['objects'][number];

/** 方角を 0.1 度に丸める（360 に丸まったら 0） */
const roundAzimuth = (deg: number) => (Math.round(deg * 10) / 10) % 360;

const MIN_DISTANCE = 1;
const MAX_DISTANCE = 20;

const DEFAULT_ARC_WIDTH = 120;

type TypedLayout = Exclude<Ar360Config['layout'], { type: 'manual' }>;

/** 編集中に距離・広がりの欄を空にしていたら（NaN）、既定の値にする（すべての物の方角・距離が NaN になるのを防ぐ） */
function readableLayout(layout: TypedLayout): TypedLayout {
  if (
    Number.isFinite(layout.distance) &&
    (layout.type !== 'arc' || Number.isFinite(layout.width))
  ) {
    return layout;
  }
  const distance = Number.isFinite(layout.distance) ? layout.distance : DEFAULT_DISTANCE;
  if (layout.type !== 'arc') return { ...layout, distance };
  const width = Number.isFinite(layout.width) ? layout.width : DEFAULT_ARC_WIDTH;
  return { ...layout, distance, width };
}

/**
 * いま見えている位置のまま、並べ方を「個別に指定」にする。
 * 「ばらばら」は距離の 0.6〜1.4 倍に置くので、「個別に指定」の範囲（1〜20 m）へ詰める
 */
export function toManual(config: Ar360Config): Ar360Config {
  if (config.layout.type === 'manual') return config;
  const placements = placeObjects(config.objects, readableLayout(config.layout));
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

/**
 * 並べ方の型を選び直す。型へ戻すときは、オブジェクトごとの方角・距離を消す（型では書けないため）。
 * 前の並べ方の段差が残る変え方では、高さも消す（resetsHeights）
 */
export function setLayoutType(config: Ar360Config, type: LayoutType): Ar360Config {
  if (type === 'manual') return toManual(config);
  const distance = currentDistance(config);
  const layouts: Record<Exclude<LayoutType, 'manual'>, Ar360Config['layout']> = {
    ring: { type: 'ring', distance },
    arc: { type: 'arc', distance, width: DEFAULT_ARC_WIDTH },
    front: { type: 'front', distance },
    scatter: { type: 'scatter', distance, seed: 1 },
    spiral: { type: 'spiral', distance },
  };
  const objects = config.objects.map(({ azimuth: _a, distance: _d, ...rest }) => rest);
  return {
    ...config,
    layout: layouts[type],
    objects: resetsHeights(config.layout.type, type) ? withoutHeights(objects) : objects,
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

/** 大きさ 1 倍の物が、隣と空ける間隔（m）。ラベル（幅 1.3 m）どうしが重ならない幅 */
const OBJECT_GAP = 1.5;
/** 方角を 0.1 度に丸めた分だけ近くなった物も、間隔が空いているとみなす（m） */
const GAP_TOLERANCE = 0.05;

/** 間隔を決めるときの大きさ。編集中は、欄に範囲外の数や空（NaN）が入っていることがある */
const gapScale = ({ scale = 1 }: ObjectSpec) => (Number.isFinite(scale) ? clamp(scale, 1, 3) : 1);

/** 2 つの物の間に空ける間隔。大きい物は、その分だけ広げる */
const gapBetween = (a: ObjectSpec, b: ObjectSpec) => (OBJECT_GAP / 2) * (gapScale(a) + gapScale(b));

/**
 * オブジェクトを同じ設定で複製し、右隣（同じ距離・高さ）に置いて最後に足す（docs/specs/editor-duplicate.md の R2）。
 * 右隣が空いていなければその次へずらし、一周しても空きが無ければ右隣に置く
 */
export function duplicateObject(config: Ar360Config, index: number): Ar360Config {
  if (config.objects[index] === undefined || config.objects.length >= MAX_OBJECTS) return config;
  const manual = toManual(config);
  const source = manual.objects[index] as ObjectSpec;
  const points = placeObjects(manual.objects, manual.layout).map((place) => ({
    x: Math.sin((place.azimuth * Math.PI) / 180) * place.distance,
    y: place.height,
    z: -Math.cos((place.azimuth * Math.PI) / 180) * place.distance,
  }));
  const origin = points[index] as Vector3;
  const distance = Math.hypot(origin.x, origin.z);
  const half = Math.min(1, gapBetween(source, source) / (2 * distance));
  const step = (2 * Math.asin(half) * 180) / Math.PI;
  const at = (k: number) => {
    const azimuth = (source.azimuth as number) + k * step;
    const rad = (azimuth * Math.PI) / 180;
    return { azimuth, x: Math.sin(rad) * distance, z: -Math.cos(rad) * distance };
  };
  const isFree = ({ x, z }: { x: number; z: number }) =>
    points.every((p, i) => {
      const gap = gapBetween(source, manual.objects[i] as ObjectSpec) - GAP_TOLERANCE;
      return i === index || Math.hypot(p.x - x, p.y - origin.y, p.z - z) >= gap;
    });
  // 一周して元の物の左隣まで。ちょうど割り切れるときに、小数の誤差で最後の 1 つを落とさない
  const around = Math.floor(360 / step + 1e-6);
  const spots = Array.from({ length: Math.max(1, around - 1) }, (_, k) => at(k + 1));
  const spot = spots.find(isFree) ?? at(1);
  const copy = { ...source, azimuth: roundAzimuth(spot.azimuth % 360) };
  return { ...manual, objects: [...manual.objects, copy] };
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
    case 'divider':
      return { type };
    case 'spacer':
      return { type, size: 'medium' };
    case 'note':
      return { type, text: '注意書き' };
    case 'share':
      return { type, text: '友だちに教える' };
    case 'faq':
      return {
        type,
        questions: [
          {
            question: 'アプリは必要ですか？',
            answer: 'いいえ。スマホのブラウザでそのまま体験できます',
          },
        ],
      };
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

/** LP を持つ設定（360 度・画像トラッキングのどちらも）。LP の編集はどちらにも同じように効く */
type WithLp = { lp: Lp };

function withBlocks<C extends WithLp>(config: C, blocks: LpBlock[]): C {
  return { ...config, lp: { ...config.lp, blocks } };
}

/** 部品を開始ボタンの前（ボタンが無ければ最後）に足す */
export function addBlock<C extends WithLp>(config: C, block: LpBlock): C {
  const { blocks } = config.lp;
  if (blocks.length >= MAX_BLOCKS) return config;
  const button = blocks.findIndex((b) => b.type === 'button');
  const at = button === -1 ? blocks.length : button;
  return withBlocks(config, [...blocks.slice(0, at), block, ...blocks.slice(at)]);
}

export function moveBlock<C extends WithLp>(config: C, from: number, to: number): C {
  const blocks = [...config.lp.blocks];
  if (to < 0 || to >= blocks.length) return config;
  const [moved] = blocks.splice(from, 1);
  blocks.splice(to, 0, moved as LpBlock);
  return withBlocks(config, blocks);
}

/** キャンバスで書き換えた文字を、見出し・文・開始ボタン・注意書き・共有ボタンの部品に入れる。それ以外の部品なら変えない */
export function setBlockText<C extends WithLp>(config: C, index: number, text: string): C {
  const block = config.lp.blocks[index];
  if (
    block?.type !== 'heading' &&
    block?.type !== 'text' &&
    block?.type !== 'button' &&
    block?.type !== 'note' &&
    block?.type !== 'share'
  ) {
    return config;
  }
  return withBlocks(
    config,
    config.lp.blocks.map((b, i) => (i === index ? { ...block, text } : b)),
  );
}

/** キャンバスで書き換えた箇条書きの各行を入れる。箇条書きでなければ変えない */
export function setBlockItems<C extends WithLp>(config: C, index: number, items: string[]): C {
  const block = config.lp.blocks[index];
  if (block?.type !== 'list') return config;
  return withBlocks(
    config,
    config.lp.blocks.map((b, i) => (i === index ? { ...block, items } : b)),
  );
}

/** 部品を複製できるか。開始ボタンはちょうど 1 つなので複製しない */
export function canDuplicateBlock(config: WithLp, index: number): boolean {
  const { blocks } = config.lp;
  const block = blocks[index];
  return block !== undefined && block.type !== 'button' && blocks.length < MAX_BLOCKS;
}

/** 部品を同じ設定で複製し、すぐ下に入れる（docs/specs/editor-duplicate.md の R4） */
export function duplicateBlock<C extends WithLp>(config: C, index: number): C {
  if (!canDuplicateBlock(config, index)) return config;
  const { blocks } = config.lp;
  return withBlocks(config, [...blocks.slice(0, index + 1), ...blocks.slice(index)]);
}

/** 部品を消す。開始ボタン（体験を始められなくなる）と、最後の 1 つは消さない */
export function removeBlock<C extends WithLp>(config: C, index: number): C {
  const { blocks } = config.lp;
  if (blocks.length <= 1 || blocks[index]?.type === 'button') return config;
  return withBlocks(
    config,
    blocks.filter((_, i) => i !== index),
  );
}

/**
 * 編集中の設定の誤り（「項目: 理由」の形、画像の誤りは文のまま）。無ければ空。
 * 画像トラッキングは LP と部品の素材を確かめる（かざす画像とリンクの URL は確定のときにサーバーが確かめる）
 */
export function draftErrors(
  config: ArConfig,
  uploads: UploadedImage[],
  media: UploadedMedia[],
): string[] {
  const parsed = parseArConfig(config);
  if (!parsed.ok) return parsed.errors;
  if (isImageTracking(parsed.config)) return partAssetErrors(parsed.config, uploads, media);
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
type LpBackground = Lp['background'];

/** 雲を なし から選んだときの色（決定 195） */
export const DEFAULT_CLOUD_COLOR = '#FFFFFF';

/** 地面の種類を海にしたときの既定（docs/specs/sea-background.md の決定 5） */
export const DEFAULT_SEA = { type: 'sea', color: '#17608F', waveColor: '#CFEFFA' } as const;

/** 遠くの景色を街並みにしたときの既定（docs/specs/city-background.md の決定 4） */
export const DEFAULT_CITY = { type: 'city', color: '#1B2340', windowColor: '#FFD98A' } as const;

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
export function switchLpBackground<C extends WithLp>(
  config: C,
  type: LpBackground['type'],
  uploads: UploadedImage[],
): C | null {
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
  return stableJson(withoutImplicitNone(a)) === stableJson(withoutImplicitNone(b));
}

/**
 * 画面で見せる設定。周囲の演出の色のうち、打っている途中（#RRGGBB でない）ものは外す。
 * 雲の色が打っている途中なら、雲を なし で見せる（決定 196）。
 * 海の色・波の色が打っている途中なら、その色だけ既定の色で見せる（sea-background.md の決定 7）。ビルの色・窓の明かり・地面・地面の線も同じ（city-background.md の決定 5・12）。
 * 光らせた物の色が打っている途中なら、その物は光らせずに見せる（光の輪のグラデーションが色を読めず、描画が止まるため）。
 * 並べ方の距離・広がりの欄が空なら、既定の値の並びで見せる（editor-duplicate.md の決定 9）。
 * ほかの項目はそのまま見せる（色を打っている間もほかの編集はすぐ映す）
 */
export function previewConfig<C extends ArConfig>(config: C): C {
  return previewAmbient(
    previewGlow(previewSkyline(previewGround(previewWater(previewClouds(previewLayout(config)))))),
  );
}

function previewLayout<C extends ArConfig>(config: C): C {
  if (isImageTracking(config) || config.layout.type === 'manual') return config;
  const layout = readableLayout(config.layout);
  return layout === config.layout ? config : { ...config, layout };
}

function previewGlow<C extends ArConfig>(config: C): C {
  if (isImageTracking(config)) return config;
  const typing = (o: Ar360Config['objects'][number]) => o.glow === true && !HEX_COLOR.test(o.color);
  if (!config.objects.some(typing)) return config;
  return { ...config, objects: config.objects.map((o) => (typing(o) ? { ...o, glow: false } : o)) };
}

function previewClouds<C extends ArConfig>(config: C): C {
  if (isImageTracking(config)) return config;
  const background = config.background;
  if (background.type !== 'procedural' || background.clouds === undefined) return config;
  if (background.clouds.amount === 'none' || HEX_COLOR.test(background.clouds.color)) return config;
  return { ...config, background: { ...background, clouds: { amount: 'none' } } };
}

function previewWater<C extends ArConfig>(config: C): C {
  if (isImageTracking(config)) return config;
  const background = config.background;
  if (background.type !== 'procedural' || background.water?.type !== 'sea') return config;
  const { color, waveColor } = background.water;
  if (HEX_COLOR.test(color) && HEX_COLOR.test(waveColor)) return config;
  const water = {
    type: 'sea' as const,
    color: HEX_COLOR.test(color) ? color : DEFAULT_SEA.color,
    waveColor: HEX_COLOR.test(waveColor) ? waveColor : DEFAULT_SEA.waveColor,
  };
  return { ...config, background: { ...background, water } };
}

// キャンバスは読めない色を無視して直前の色のまま塗るので、地面が月や太陽の色になる
function previewGround<C extends ArConfig>(config: C): C {
  if (isImageTracking(config)) return config;
  const background = config.background;
  if (background.type !== 'procedural') return config;
  const { ground, gridLine } = background;
  if (HEX_COLOR.test(ground) && HEX_COLOR.test(gridLine)) return config;
  return {
    ...config,
    background: {
      ...background,
      ground: HEX_COLOR.test(ground) ? ground : DEFAULT_SKY.ground,
      gridLine: HEX_COLOR.test(gridLine) ? gridLine : DEFAULT_SKY.gridLine,
    },
  };
}

function previewSkyline<C extends ArConfig>(config: C): C {
  if (isImageTracking(config)) return config;
  const background = config.background;
  if (background.type !== 'procedural' || background.skyline?.type !== 'city') return config;
  const { color, windowColor } = background.skyline;
  if (HEX_COLOR.test(color) && HEX_COLOR.test(windowColor)) return config;
  const skyline = {
    type: 'city' as const,
    color: HEX_COLOR.test(color) ? color : DEFAULT_CITY.color,
    windowColor: HEX_COLOR.test(windowColor) ? windowColor : DEFAULT_CITY.windowColor,
  };
  return { ...config, background: { ...background, skyline } };
}

function previewAmbient<C extends ArConfig>(config: C): C {
  const ambient = config.features.ambient;
  if (ambient === undefined || ambient.type === 'none') return config;
  const colors = ambient.colors.filter((c) => HEX_COLOR.test(c));
  if (colors.length === ambient.colors.length) return config;
  return {
    ...config,
    features: {
      ...config.features,
      ambient: colors.length === 0 ? { type: 'none' } : { ...ambient, colors },
    },
  };
}

/**
 * 「なし」「出さない」など、設定に無いのと同じ意味の値を比べる前に取り除く
 * （周囲の演出の「なし」は決定 122、撮影ボタンの「出さない」は決定 162、クリアのメッセージの「なし」は決定 172、雲の「なし」は決定 192、海の「なし」は sea-background.md の R5、街並みの「なし」は city-background.md の R4、
 * 写真の文字の空は photo-caption.md の決定 6、押したときの演出の「出さない」は ar360-tap-burst.md の R7、登場のしかたの「ふくらむ」は ar360-entrance-style.md の R6、見つける順番の OFF は find-game-order.md の R10、
 * オブジェクトの光らせない（glow: false）は光らせるの仕様の決定 8、はずれでない（decoy: false）は find-game-decoy.md の R9、揺れ方の「ふわふわ浮く」は ar360-object-motion.md の R7）
 */
export function withoutImplicitNone(value: unknown): unknown {
  const config = value as {
    features?: {
      ambient?: { type?: unknown };
      completion?: { type?: unknown };
      tap?: unknown;
      entrance?: unknown;
      findOrder?: unknown;
    };
    ui?: { photo?: unknown; photoCaption?: unknown };
    background?: {
      clouds?: { amount?: unknown };
      water?: { type?: unknown };
      skyline?: { type?: unknown };
    };
    objects?: unknown;
  } | null;
  let result = config;
  if (config?.background?.clouds?.amount === 'none') {
    result = { ...config, background: { ...config.background, clouds: undefined } };
  }
  if (config?.background?.water?.type === 'none') {
    result = { ...result, background: { ...result?.background, water: undefined } };
  }
  if (config?.background?.skyline?.type === 'none') {
    result = { ...result, background: { ...result?.background, skyline: undefined } };
  }
  if (config?.features?.ambient?.type === 'none') {
    result = { ...result, features: { ...config.features, ambient: undefined } };
  }
  if (config?.features?.completion?.type === 'none') {
    result = { ...result, features: { ...result?.features, completion: undefined } };
  }
  if (config?.features?.tap === 'none') {
    result = { ...result, features: { ...result?.features, tap: undefined } };
  }
  if (config?.features?.entrance === 'pop') {
    result = { ...result, features: { ...result?.features, entrance: undefined } };
  }
  if (config?.features?.findOrder === false) {
    result = { ...result, features: { ...result?.features, findOrder: undefined } };
  }
  if (config?.ui?.photo === 'none') {
    result = { ...result, ui: { ...config.ui, photo: undefined } };
  }
  if (config?.ui?.photoCaption === '') {
    result = { ...result, ui: { ...result?.ui, photoCaption: undefined } };
  }
  const objects = config?.objects;
  const isImplicit = (o?: { glow?: unknown; decoy?: unknown; motion?: unknown } | null) =>
    o?.glow === false || o?.decoy === false || o?.motion === 'float';
  if (Array.isArray(objects) && objects.some(isImplicit)) {
    const plain = objects.map((o) => ({
      ...o,
      ...(o?.glow === false && { glow: undefined }),
      ...(o?.decoy === false && { decoy: undefined }),
      ...(o?.motion === 'float' && { motion: undefined }),
    }));
    result = { ...result, objects: plain };
  }
  return result;
}

/** キーの順に関わらず同じになる文字列。値が undefined の項目は無いのと同じ */
export function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([x], [y]) => (x < y ? -1 : 1));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'undefined';
}

export type Vector3 = { x: number; y: number; z: number };

const MIN_HEIGHT = -2;
const MAX_HEIGHT = 5;
const round1 = (n: number) => Math.round(n * 10) / 10;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/**
 * オブジェクトのいまの位置を X・Y・Z（m、体験する人が原点。X は右・Y は上・Z は手前が正）で返す。
 * 方角 0（正面）は Z が負（生成ページの three.js と同じ向き）
 */
export function objectPosition(config: Ar360Config, index: number): Vector3 {
  const layout = config.layout.type === 'manual' ? config.layout : readableLayout(config.layout);
  const place = placeObjects(config.objects, layout)[index] as ReturnType<
    typeof placeObjects
  >[number];
  const rad = (place.azimuth * Math.PI) / 180;
  return {
    x: round1(Math.sin(rad) * place.distance) + 0,
    y: place.height,
    z: round1(-Math.cos(rad) * place.distance) + 0,
  };
}

/**
 * オブジェクトを X・Y・Z の位置へ置く（型の並べ方なら先に「個別に指定」にする）。
 * 体験する人からの距離は 1〜20 m、高さは −2〜5 m の内側で止め、方角・距離・高さは 0.1 に丸める
 */
export function placeObjectAt(config: Ar360Config, index: number, at: Vector3): Ar360Config {
  const manual = toManual(config);
  const horizontal = Math.hypot(at.x, at.z);
  const azimuth = horizontal === 0 ? 0 : (Math.atan2(at.x, -at.z) * 180) / Math.PI;
  const placed = {
    azimuth: roundAzimuth((azimuth + 360) % 360),
    distance: round1(clamp(horizontal, MIN_DISTANCE, MAX_DISTANCE)),
    height: round1(clamp(at.y, MIN_HEIGHT, MAX_HEIGHT)),
  };
  return {
    ...manual,
    objects: manual.objects.map((o, i) => (i === index ? { ...o, ...placed } : o)),
  };
}

/** 角度を −180〜180 度に収め、1 度に丸める */
export function normalizeAngle(deg: number): number {
  const wrapped = ((((Math.round(deg) + 180) % 360) + 360) % 360) - 180;
  return wrapped === -180 && deg > 0 ? 180 : wrapped;
}

/** 向き（度）と大きさを変える。向きは −180〜180 度に収めて 1 度に、大きさは 0.2〜3 倍に止めて 0.01 に丸める */
export function transformObject(
  config: Ar360Config,
  index: number,
  change: { rotation?: Vector3; scale?: number },
): Ar360Config {
  return {
    ...config,
    objects: config.objects.map((o, i) => {
      if (i !== index) return o;
      const next = { ...o };
      if (change.rotation !== undefined) {
        next.rotation = {
          x: normalizeAngle(change.rotation.x),
          y: normalizeAngle(change.rotation.y),
          z: normalizeAngle(change.rotation.z),
        };
      }
      if (change.scale !== undefined) {
        next.scale = Math.round(clamp(change.scale, 0.2, 3) * 100) / 100;
      }
      return next;
    }),
  };
}
