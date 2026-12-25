import { stableJson } from '../ar360/editing';
import type { ImageTrackingConfig, ImageTrackingPart } from './config';
import { setPart, takesPlace } from './editing';

type Field = {
  name: string;
  /** その項目を持てる部品か。右の設定に欄が出る部品と同じにする */
  has: (part: ImageTrackingPart) => boolean;
  /** 設定の項目と、書いていないときの意味 */
  keys: Record<string, unknown>;
};

const typeIn =
  (...types: ImageTrackingPart['type'][]) =>
  (part: ImageTrackingPart) =>
    types.includes(part.type);
const seen = (part: ImageTrackingPart) => part.type !== 'narration';

/** 種類が違うと意味が違うので、同じ種類の部品だけに入れる項目（docs/specs/editor-align-parts.md の R1） */
const SAME_TYPE = {
  shape: { name: '形', has: typeIn('shape'), keys: { shape: undefined } },
  color: {
    name: '色',
    has: typeIn('shape', 'text', 'card', 'link'),
    keys: { color: undefined, textColor: undefined },
  },
  spin: { name: '自転する', has: typeIn('shape'), keys: { spin: undefined } },
  size: { name: '幅', has: takesPlace, keys: { size: undefined } },
} satisfies Record<string, Field>;

/** どの種類でも同じ意味なので、持てる部品すべてに入れる項目 */
const ANY_TYPE = {
  tilt: {
    name: '傾き',
    // 3D の形は、傾きによらずいつも立つ
    has: (part) => takesPlace(part) && part.type !== 'shape',
    keys: { tilt: undefined },
  },
  z: { name: '浮かせる高さ', has: takesPlace, keys: { z: undefined } },
  appear: { name: '登場の仕方', has: seen, keys: { appear: undefined } },
  delay: { name: '待ち時間', has: seen, keys: { delay: 0 } },
  orbit: {
    name: '中心の周りを回る',
    has: typeIn('shape', 'image', 'text'),
    keys: { orbit: undefined },
  },
  motion: {
    name: '出た後の動き',
    has: typeIn('shape', 'image', 'text', 'link'),
    keys: { motion: 'still' },
  },
} satisfies Record<string, Field>;

const FIELDS: Record<PartAlignField, Field> = { ...SAME_TYPE, ...ANY_TYPE };

export type PartAlignField = keyof typeof SAME_TYPE | keyof typeof ANY_TYPE;

export const alignPartName = (field: PartAlignField): string => FIELDS[field].name;

/** その項目の、設定の中の場所（誤りを探す） */
export const alignPartKeys = (field: PartAlignField): string[] => Object.keys(FIELDS[field].keys);

/** index の部品を手本に、その項目を入れる先（部品の番号）。手本が持てない項目なら空 */
function targets({ parts }: ImageTrackingConfig, index: number, field: PartAlignField): number[] {
  const model = parts[index] as ImageTrackingPart;
  const { has } = FIELDS[field];
  if (!has(model)) return [];
  return parts.flatMap((part, i) =>
    i !== index && has(part) && (field in ANY_TYPE || part.type === model.type) ? [i] : [],
  );
}

/** いま押せる項目。same は同じ種類の部品だけ、any は種類を問わず入れる項目 */
export function alignPartFields(
  config: ImageTrackingConfig,
  index: number,
): { same: PartAlignField[]; any: PartAlignField[] } {
  const usable = (fields: object) =>
    (Object.keys(fields) as PartAlignField[]).filter(
      (field) => targets(config, index, field).length > 0,
    );
  return { same: usable(SAME_TYPE), any: usable(ANY_TYPE) };
}

/** 部品の、その項目の中身。書いていないのと同じ意味の値は undefined にする（写すときに項目ごと消す） */
function fieldValue(config: ImageTrackingConfig, index: number, field: PartAlignField) {
  const part = config.parts[index] as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(FIELDS[field].keys).map(([key, empty]) => [
      key,
      part[key] === empty ? undefined : part[key],
    ]),
  );
}

/** 入れる先がすべて、その項目で index の部品と同じか */
export function isPartAligned(
  config: ImageTrackingConfig,
  index: number,
  field: PartAlignField,
): boolean {
  const key = (i: number) => stableJson(fieldValue(config, i, field)).toLowerCase();
  const wanted = key(index);
  return targets(config, index, field).every((i) => key(i) === wanted);
}

/** index の部品の、その項目をほかの部品に入れる。もうそろっていれば変えない */
export function alignParts(
  config: ImageTrackingConfig,
  index: number,
  field: PartAlignField,
): ImageTrackingConfig {
  if (isPartAligned(config, index, field)) return config;
  const value = fieldValue(config, index, field);
  return targets(config, index, field).reduce((next, i) => setPart(next, i, value), config);
}
