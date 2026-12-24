import type { Ar360Config } from './config';
import { objectPosition, stableJson, toManual } from './editing';

type ObjectSpec = Ar360Config['objects'][number];

/** そろえられる項目と、ボタンの名前（docs/specs/editor-align-objects.md） */
export const ALIGN_FIELDS = {
  shape: '形',
  color: '色',
  glow: '光らせる',
  height: '高さ',
  orbit: '周りを回る',
  motion: '揺れ方',
  rotation: '向き',
  scale: '大きさ',
} as const;

export type AlignField = keyof typeof ALIGN_FIELDS;

const LEVEL = { x: 0, y: 0, z: 0 };

/** 物の、その項目の中身。設定に無いのと同じ意味の値は undefined にする（写すときに項目ごと消す） */
function fieldValue(config: Ar360Config, index: number, field: AlignField): Partial<ObjectSpec> {
  const o = config.objects[index] as ObjectSpec;
  switch (field) {
    case 'shape':
      return { shape: o.shape };
    case 'color':
      return { color: o.color };
    case 'glow':
      return { glow: o.glow === true ? true : undefined };
    case 'height':
      return { height: objectPosition(config, index).y };
    case 'orbit':
      return { orbit: o.orbit };
    case 'motion':
      return { motion: o.motion === 'float' ? undefined : o.motion };
    case 'rotation':
      return { rotation: o.rotation ?? LEVEL, spin: o.spin ?? true };
    case 'scale':
      return { scale: o.scale ?? 1 };
  }
}

/** すべての物の、その項目が index の物と同じか */
export function isAligned(config: Ar360Config, index: number, field: AlignField): boolean {
  const key = (i: number) => stableJson(fieldValue(config, i, field)).toLowerCase();
  const wanted = key(index);
  return config.objects.every((_, i) => key(i) === wanted);
}

/** index の物の、その項目をほかのすべての物に入れる。もうそろっていれば変えない */
export function alignObjects(config: Ar360Config, index: number, field: AlignField): Ar360Config {
  if (isAligned(config, index, field)) return config;
  const value = fieldValue(config, index, field);
  const missing = Object.entries(value).filter(([, v]) => v === undefined);
  // 型の並べ方のまま高さを書き込むと、並べ方を選び直しても段差が戻らない（resetsHeights）。手で動かしたときと同じ形にする
  const base = field === 'height' ? toManual(config) : config;
  return {
    ...base,
    objects: base.objects.map((o) => {
      const next = { ...o, ...value };
      for (const [key] of missing) delete next[key as keyof ObjectSpec];
      return next;
    }),
  };
}
