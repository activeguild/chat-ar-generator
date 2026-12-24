import { AMBIENT_TYPES } from '../ar360/config';

/**
 * 周囲の演出の見本を付ける選択肢の value。stars・hearts のような値は、押したときの演出や
 * ほかの質問でも使われるので、前置きを付けて区別する（docs/specs/ambient-choice-samples.md）
 */
const PREFIX = 'particle-';

const types: readonly string[] = AMBIENT_TYPES;

/** 選択肢の value が指す周囲の演出。演出の見本の選択肢でなければ undefined */
export function sampleAmbient(value: string): string | undefined {
  if (!value.startsWith(PREFIX)) return undefined;
  const type = value.slice(PREFIX.length);
  return types.includes(type) ? type : undefined;
}

/** 見本の画像。public/ から配る */
export const ambientSampleImage = (type: string) => `/ambients/${type}.jpg`;
