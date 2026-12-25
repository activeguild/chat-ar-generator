import { OBJECT_MOTIONS } from '../ar360/config';

/**
 * 物の揺れ方の見本を付ける選択肢の value。float・still のような値だけでは何の質問か分からないので、
 * 前置きを付けて区別する（docs/specs/motion-choice-samples.md）
 */
const PREFIX = 'motion-';

/** 画像トラッキングの揺れ方（PART_MOTIONS）も同じ 5 つ */
const motions: readonly string[] = OBJECT_MOTIONS;

/** 選択肢の value が指す揺れ方。揺れ方の見本の選択肢でなければ undefined */
export function sampleMotion(value: string): string | undefined {
  if (!value.startsWith(PREFIX)) return undefined;
  const motion = value.slice(PREFIX.length);
  return motions.includes(motion) ? motion : undefined;
}
