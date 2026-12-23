import { OBJECT_SHAPES } from '../ar360/config';

/**
 * 形の見本を付ける選択肢の value。形の値だけだと、周囲の演出（hearts・flowers など）や
 * ほかの質問の値と紛れるので、前置きを付けて区別する（docs/specs/shape-choice-samples.md）
 */
const PREFIX = 'shape-';

const shapes: readonly string[] = OBJECT_SHAPES;

/** 選択肢の value が指す形。形の見本の選択肢でなければ undefined */
export function sampleShape(value: string): string | undefined {
  if (!value.startsWith(PREFIX)) return undefined;
  const shape = value.slice(PREFIX.length);
  return shapes.includes(shape) ? shape : undefined;
}

/** 見本の画像。public/ から配る */
export const shapeSampleImage = (shape: string) => `/shapes/${shape}.jpg`;
