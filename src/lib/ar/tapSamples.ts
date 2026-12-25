import { TAP_BURSTS } from '../ar360/config';

/**
 * 物を押したときの演出の見本を付ける選択肢の前置き。360 度は押した物から弾け、画像トラッキングは画像の上から降り、
 * 書き出す項目も違うので、前置きを分ける（docs/specs/tap-choice-samples.md の決定 2）
 */
const BURST_PREFIX = 'tapburst-';
const FALL_PREFIX = 'tapfall-';

export const TAP_PREFIXES = [BURST_PREFIX, FALL_PREFIX];

/** field は書き出す設定の項目。falls は、弾ける代わりに上から降るか */
export type TapSample = {
  field: 'features.tap' | 'features.tap.type';
  tap: (typeof TAP_BURSTS)[number];
  falls: boolean;
};

/** 選択肢の value が指す押したときの演出。その見本の選択肢でなければ undefined */
export function sampleTap(value: string): TapSample | undefined {
  const burst = TAP_BURSTS.find((t) => value === BURST_PREFIX + t);
  if (burst !== undefined) return { field: 'features.tap', tap: burst, falls: false };
  const fall = TAP_BURSTS.find((t) => value === FALL_PREFIX + t);
  return fall && { field: 'features.tap.type', tap: fall, falls: true };
}
