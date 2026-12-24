import { LP_PATTERNS } from '../ar360/config';

/**
 * LP の背景の模様の見本を付ける選択肢の value。stars・hearts・confetti のような値は、
 * 周囲の演出や押したときの演出でも使われるので、前置きを付けて区別する（docs/specs/pattern-choice-samples.md）
 */
const PREFIX = 'pattern-';

const patterns: readonly string[] = LP_PATTERNS.filter((pattern) => pattern !== 'none');

/** 選択肢の value が指す模様。模様の見本の選択肢でなければ undefined */
export function samplePattern(value: string): string | undefined {
  if (!value.startsWith(PREFIX)) return undefined;
  const pattern = value.slice(PREFIX.length);
  return patterns.includes(pattern) ? pattern : undefined;
}

/** 見本の画像。public/ から配る */
export const patternSampleImage = (pattern: string) => `/patterns/${pattern}.jpg`;
