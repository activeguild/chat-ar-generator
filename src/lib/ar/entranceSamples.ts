import { ENTRANCES } from '../ar360/config';
import { APPEARS } from '../imageTracking/config';

/**
 * 物の登場のしかたの見本を付ける選択肢の前置き。同じ spin でも、360 度と画像トラッキングでは回る向きも
 * 書き出す項目も違うので、前置きを分ける（docs/specs/entrance-choice-samples.md の決定 2）
 */
const ENTRANCE_PREFIX = 'entrance-';
const APPEAR_PREFIX = 'appear-';

export const ENTRANCE_PREFIXES = [ENTRANCE_PREFIX, APPEAR_PREFIX];

/** field は書き出す設定の項目 */
type EntranceSample = { field: 'features.entrance' | 'parts[].appear'; entrance: string };

/** 選択肢の value が指す登場のしかた。登場の見本の選択肢でなければ undefined */
export function sampleEntrance(value: string): EntranceSample | undefined {
  const entrance = ENTRANCES.find((e) => value === ENTRANCE_PREFIX + e);
  if (entrance !== undefined) return { field: 'features.entrance', entrance };
  const appear = APPEARS.find((a) => value === APPEAR_PREFIX + a);
  return appear && { field: 'parts[].appear', entrance: appear };
}
