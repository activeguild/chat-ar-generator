import { PRESET_IDS } from '../ar360/config';
import { IMAGE_TRACKING_PRESET_IDS } from '../imageTracking/config';

/**
 * 型（プリセット）の見本を付ける選択肢の value。プリセットの値だけだと、機能や部品
 * （花火の fireworks など）を選ぶ質問の値と紛れるので、前置きを付けて区別する（docs/specs/preset-choice-samples.md）
 */
const PREFIX = 'preset-';

const ids: readonly string[] = [...PRESET_IDS, ...IMAGE_TRACKING_PRESET_IDS];

/** 選択肢の value が指すプリセット。型の見本の選択肢でなければ undefined */
export function samplePreset(value: string): string | undefined {
  if (!value.startsWith(PREFIX)) return undefined;
  const id = value.slice(PREFIX.length);
  return ids.includes(id) ? id : undefined;
}

/** 見本の画像。public/ から配る */
export const presetSampleImage = (id: string) => `/presets/${id}.jpg`;
