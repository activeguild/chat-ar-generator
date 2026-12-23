import { PRESET_IDS } from '../ar360/config';
import { IMAGE_TRACKING_PRESET_IDS } from '../imageTracking/config';
import type { QuestionOption } from '../projects/types';

const ids: readonly string[] = [...PRESET_IDS, ...IMAGE_TRACKING_PRESET_IDS];

/**
 * 型（プリセット）を選ぶ質問か。fireworks のように機能の名前と同じ値もあるので、
 * 選択肢がすべてプリセットのときだけそうみなす（docs/specs/preset-choice-samples.md）
 */
export const offersPresets = (options: QuestionOption[]) =>
  options.length > 0 && options.every((o) => ids.includes(o.value));

/** 見本の画像。public/ から配る */
export const presetSampleImage = (id: string) => `/presets/${id}.jpg`;
