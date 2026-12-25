import { LAYOUT_TYPES } from '../ar360/config';

/** 並べ方の見本を付ける選択肢の value の前置き（docs/specs/layout-choice-samples.md） */
const PREFIX = 'layout-';

// 「1 つずつ場所を決める」（manual）は決まった並びが無く、見本を描けない
const layouts: readonly string[] = LAYOUT_TYPES.filter((type) => type !== 'manual');

/** 選択肢の value が指す並べ方の型。並べ方の見本の選択肢でなければ undefined */
export function sampleLayout(value: string): string | undefined {
  if (!value.startsWith(PREFIX)) return undefined;
  const layout = value.slice(PREFIX.length);
  return layouts.includes(layout) ? layout : undefined;
}

/** 見本の画像。public/ から配る */
export const layoutSampleImage = (layout: string) => `/layouts/${layout}.jpg`;
