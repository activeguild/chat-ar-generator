import { type AmbientSound, HEX_COLOR, type TapSound } from '../ar360/config';
import { previewConfig } from '../ar360/editing';
import { LP_IMAGE_LIMITS, withinLimits } from '../ar360/images';
import type { UploadedImage, UploadedMedia } from '../projects/types';
import {
  hasFeatureSound,
  hasSound,
  type ImageTrackingConfig,
  type ImageTrackingPart,
  linkUrls,
  MAX_LINKS,
  MAX_PARTS,
  MIN_SLIDES,
  PART_SIZE,
  type PART_TYPES,
} from './config';

export type PartType = (typeof PART_TYPES)[number];

export const PART_NAMES: Record<PartType, string> = {
  video: '動画',
  image: '画像',
  shape: '3D の形',
  text: '文字',
  card: '解説カード',
  character: 'キャラクター',
  link: 'リンクのボタン',
  slides: 'ページ送り',
  narration: 'ナレーション',
};

/** 部品に書いてある言葉（文字・解説カードの見出し・ボタンの文字）。言葉の無い種類は空 */
export function partWords(part: ImageTrackingPart): string {
  if (part.type === 'text') return part.text;
  if (part.type === 'card') return part.heading;
  return part.type === 'link' ? part.label : '';
}

/** 一覧に出す名前。文字・見出し・文言があればそれ、無ければ種類の名前 */
export function partName(part: ImageTrackingPart, index: number): string {
  return `${index + 1}. ${partWords(part) || PART_NAMES[part.type]}`;
}

/** 足した部品の置き場所: 画像の中央に立てて、ふわっと出す（決定 54） */
const PLACED = { x: 0, y: 0, z: 0, size: 0.5, tilt: 90, appear: 'fade' } as const;

type Assets = { uploads: UploadedImage[]; media: UploadedMedia[] };

const latestImage = (uploads: UploadedImage[]) =>
  uploads.findLast((u) => withinLimits(u, LP_IMAGE_LIMITS))?.file;
const latestMedia = (media: UploadedMedia[], kind: UploadedMedia['kind']) =>
  media.findLast((m) => m.kind === kind)?.file;

/**
 * 足す部品の初期値（決定 55）。素材が要る種類は、いちばん新しいアップロードを使う。
 * 使える素材が無ければ null（足せない）
 */
export function newPart(
  type: PartType,
  uploads: UploadedImage[],
  media: UploadedMedia[],
): ImageTrackingPart | null {
  switch (type) {
    case 'video': {
      const file = latestMedia(media, 'video');
      return file === undefined ? null : { type, file, fitImage: true, loop: false, ...PLACED };
    }
    case 'image': {
      const file = latestImage(uploads);
      return file === undefined ? null : { type, file, ...PLACED };
    }
    case 'character': {
      const file = latestImage(uploads);
      if (file !== undefined)
        return { type, media: 'image', file, lines: ['こんにちは'], ...PLACED };
      const clip = latestMedia(media, 'video');
      return clip === undefined
        ? null
        : { type, media: 'greenScreen', file: clip, lines: [], ...PLACED };
    }
    case 'shape':
      return { type, shape: 'box', color: '#2E6BE5', spin: true, ...PLACED };
    case 'text':
      return { type, text: 'テキスト', color: '#14213D', ...PLACED };
    case 'card':
      return {
        type,
        heading: '見出し',
        text: '',
        links: [],
        color: '#FFFFFF',
        textColor: '#14213D',
        ...PLACED,
      };
    case 'slides': {
      const files = uploads
        .filter((u) => withinLimits(u, LP_IMAGE_LIMITS))
        .slice(-MIN_SLIDES)
        .map((u) => u.file);
      return files.length < MIN_SLIDES ? null : { type, files, ...PLACED };
    }
    case 'narration': {
      const file = latestMedia(media, 'audio');
      return file === undefined ? null : { type, file, ...PLACED };
    }
    case 'link':
      return {
        type,
        label: '詳しく見る',
        url: '',
        color: '#2E6BE5',
        textColor: '#FFFFFF',
        ...PLACED,
      };
  }
}

const SINGLE: PartType[] = ['video', 'character', 'slides', 'narration'];

/**
 * 部品を足せるか。20 個まで、動画・キャラクター・ページ送り・ナレーションはそれぞれ 1 つまで、
 * リンクのボタンはリンク（カードのリンクを含む）が 3 個未満のときだけ、素材の要る種類は素材があるときだけ
 */
export function canAddPart(config: ImageTrackingConfig, type: PartType, assets: Assets): boolean {
  if (config.parts.length >= MAX_PARTS) return false;
  if (type === 'link' && linkUrls(config).length >= MAX_LINKS) return false;
  if (SINGLE.includes(type) && config.parts.some((p) => p.type === type)) return false;
  return newPart(type, assets.uploads, assets.media) !== null;
}

/**
 * 部品を変えた後の音のボタン（決定 57）。音の出る部品が無くなったら「出さない」にし、
 * 無かったところへできたら（消して足し直す・キャラクターに声を付けるなど）下に出す。
 * 音の出る部品がある・無いが変わらなければ、ユーザーが選んだ位置を変えない
 */
function withSoundButton(
  before: ImageTrackingConfig,
  after: ImageTrackingConfig,
): ImageTrackingConfig {
  const had = hasSound(before);
  const has = hasSound(after);
  if (had && !has && !hasFeatureSound(after.features))
    return { ...after, ui: { ...after.ui, sound: 'none' } };
  if (!had && has && after.ui.sound === 'none')
    return { ...after, ui: { ...after.ui, sound: 'bottom' } };
  return after;
}

/** 押したときの音・環境音を変える。「なし」にしてほかに音が無ければ、音のボタンも出さない（出したままだと確定できない） */
export function setPartSound(
  config: ImageTrackingConfig,
  sound: { tapSound: TapSound } | { ambientSound: AmbientSound },
): ImageTrackingConfig {
  const next = { ...config, features: { ...config.features, ...sound } };
  if (hasFeatureSound(next.features) || hasSound(config)) return next;
  return { ...next, ui: { ...next.ui, sound: 'none' } };
}

export function addPart(config: ImageTrackingConfig, part: ImageTrackingPart): ImageTrackingConfig {
  return withSoundButton(config, { ...config, parts: [...config.parts, part] });
}

/** 部品を複製できるか。1 つまでの部品と、リンクが 3 個を超える複製はできない */
export function canDuplicatePart(config: ImageTrackingConfig, index: number): boolean {
  const part = config.parts[index];
  if (part === undefined || config.parts.length >= MAX_PARTS || SINGLE.includes(part.type)) {
    return false;
  }
  const links = linkUrls({ ...config, parts: [...config.parts, part] });
  return links.length <= MAX_LINKS;
}

/** 部品の X・Y の上限（下限は符号を変えたもの） */
export const MAX_POSITION = 1.5;
const MIN_SIZE = 0.05;
const MAX_SIZE = 2;
/** 複製した部品と元の部品の間（かざす画像の幅に対する割合） */
const PART_GAP = 0.05;
/** 縦・横・奥行きの差がどれもこれより小さい部品は、ほぼ同じ場所にあるとみなす。空きが無いときにずらす幅でもある */
const SAME_PLACE = 0.1;

/** 画面で場所を取る部品か（声だけの部品と、画像にぴったり重ねる動画は、置き場所の項目を使わない） */
export const takesPlace = (part: ImageTrackingPart) =>
  part.type !== 'narration' && !(part.type === 'video' && part.fitImage);

/**
 * 複製を置く横の位置。右隣から右へ、無ければ左隣から左へ、別の部品の無い所を探す。
 * どこも空いていなければ、0.1 ずつずらした所を同じ順に探す
 */
function duplicateX(config: ImageTrackingConfig, part: ImageTrackingPart): number {
  // 編集中は、欄に範囲外の数や空（NaN）が入っていることがある。進まない幅で探し続けないように範囲で止める
  const from = Number.isFinite(part.x) ? clamp(part.x, -MAX_POSITION, MAX_POSITION) : 0;
  const size = Number.isFinite(part.size) ? clamp(part.size, MIN_SIZE, MAX_SIZE) : MIN_SIZE;
  const others = config.parts.filter(takesPlace);
  const isFree = (x: number) =>
    !others.some(
      (p) =>
        hundredths(Math.abs(p.x - x)) < SAME_PLACE &&
        hundredths(Math.abs(p.y - part.y)) < SAME_PLACE &&
        hundredths(Math.abs(p.z - part.z)) < SAME_PLACE,
    );
  const spots = [size + PART_GAP, SAME_PLACE].flatMap((step) =>
    [step, -step].flatMap((move) =>
      Array.from({ length: Math.floor((2 * MAX_POSITION) / step) }, (_, k) =>
        hundredths(from + move * (k + 1)),
      ).filter((x) => Math.abs(x) <= MAX_POSITION),
    ),
  );
  // どの大きさ・場所でも、0.1 ずらした所は左右のどちらかにある
  return spots.find(isFree) ?? (spots.at(-1) as number);
}

/** 部品を同じ設定で複製し、隣に置いて最後に足す（docs/specs/editor-duplicate.md の R3） */
export function duplicatePart(config: ImageTrackingConfig, index: number): ImageTrackingConfig {
  if (!canDuplicatePart(config, index)) return config;
  const part = config.parts[index] as ImageTrackingPart;
  return { ...config, parts: [...config.parts, { ...part, x: duplicateX(config, part) }] };
}

/** 部品を消す。動画を消したときは、動画の後に出す印も外す（待つ動画が無くなるため） */
export function removePart(config: ImageTrackingConfig, index: number): ImageTrackingConfig {
  const removed = config.parts[index];
  const kept = config.parts.filter((_, i) => i !== index);
  const parts =
    removed?.type === 'video'
      ? kept.map(({ afterVideo: _, ...rest }) => rest as ImageTrackingPart)
      : kept;
  return withSoundButton(config, { ...config, parts });
}

function patched(part: ImageTrackingPart, patch: Record<string, unknown>): ImageTrackingPart {
  const next: Record<string, unknown> = { ...part, ...patch };
  for (const [key, value] of Object.entries(patch)) if (value === undefined) delete next[key];
  return next as ImageTrackingPart;
}

/** 指定した部品の項目を変える（undefined を渡した任意の項目は消す）。部品の種類ごとに項目が違うので、patch はその部品の項目を渡す */
export function setPart(
  config: ImageTrackingConfig,
  index: number,
  patch: Record<string, unknown>,
): ImageTrackingConfig {
  return withSoundButton(config, {
    ...config,
    parts: config.parts.map((p, i) => (i === index ? patched(p, patch) : p)),
  });
}

export type PartTransform = { x: number; y: number; z: number; size: number; tilt: number };

const round = (value: number, step: number) => Math.round(value / step) * step;
export const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));
// 0.01 単位に丸めた値の、浮動小数の端数を落とす（0.07 * 100 / 100 などで 0.07000000000000001 になる）
export const hundredths = (value: number) => Number(round(value, 0.01).toFixed(2));

/** 3D ビューで動かした置き場所を、設定の範囲で止めて丸める（位置と大きさは 0.01、傾きは 1 度。決定 55） */
export function transformPart(
  config: ImageTrackingConfig,
  index: number,
  t: PartTransform,
): ImageTrackingConfig {
  return setPart(config, index, {
    x: hundredths(clamp(t.x, -MAX_POSITION, MAX_POSITION)),
    y: hundredths(clamp(t.y, -MAX_POSITION, MAX_POSITION)),
    z: hundredths(clamp(t.z, 0, 1)),
    size: hundredths(clamp(t.size, PART_SIZE.min, PART_SIZE.max)),
    tilt: Math.round(clamp(t.tilt, 0, 90)),
  });
}

// 3D ビューで押しただけ・ほかの項目だけを動かしたときに、この幅に収まる項目は変えない（元の値を丸め直さない）
const TOLERANCE: PartTransform = { x: 0.005, y: 0.005, z: 0.005, size: 0.005, tilt: 0.5 };

/** 3D ビューで動かした結果のうち、動いた項目だけを設定に入れる。何も動いていなければ同じ設定を返す */
export function applyTransform(
  config: ImageTrackingConfig,
  index: number,
  t: PartTransform,
): ImageTrackingConfig {
  const part = config.parts[index];
  if (part === undefined) return config;
  const keys = ['x', 'y', 'z', 'size', 'tilt'] as const;
  const moved = keys.filter((k) => Math.abs(t[k] - part[k]) >= TOLERANCE[k]);
  if (moved.length === 0) return config;
  const rounded = transformPart(config, index, t).parts[index] as ImageTrackingPart;
  return setPart(config, index, Object.fromEntries(moved.map((k) => [k, rounded[k]])));
}

/** 打っている途中の色（#RRGGBB でない）の代わりに見せる色。three.js が色の警告を出さないようにする */
const PENDING_COLOR = '#888888';

/** タップの演出の打っている途中の色を外す（周囲の演出と同じ扱い。全部が途中なら出さない） */
function previewTap(config: ImageTrackingConfig): ImageTrackingConfig {
  const tap = config.features.tap;
  if (tap === undefined || tap.type === 'none') return config;
  const colors = tap.colors.filter((c) => HEX_COLOR.test(c));
  if (colors.length === tap.colors.length) return config;
  return {
    ...config,
    features: {
      ...config.features,
      tap: colors.length === 0 ? { type: 'none' } : { ...tap, colors },
    },
  };
}

/**
 * 3D ビューで見せる設定。打っている途中の色だけを外し（部品の色は灰色、周囲の演出・タップの演出の色は外す）、
 * ほかの項目はそのまま見せる（色を打っている間もほかの編集はすぐ映す）
 */
export function previewImageTracking(config: ImageTrackingConfig): ImageTrackingConfig {
  const shown = previewTap(previewConfig(config));
  let changed = false;
  const parts = shown.parts.map((part) => {
    const fixes: Record<string, string> = {};
    for (const key of ['color', 'textColor'] as const) {
      const value = (part as Record<string, unknown>)[key];
      if (typeof value === 'string' && !HEX_COLOR.test(value)) fixes[key] = PENDING_COLOR;
    }
    if (Object.keys(fixes).length === 0) return part;
    changed = true;
    return { ...part, ...fixes } as ImageTrackingPart;
  });
  return changed ? { ...shown, parts } : shown;
}
