import type { NewBlockType } from '../ar360/editing';

/** LP に足せる部品（開始ボタンはちょうど 1 つなので足さない）。編集画面の選択欄・見本の並び順 */
export const LP_PART_TYPES: readonly NewBlockType[] = [
  'heading',
  'text',
  'list',
  'image',
  'logo',
  'howTo',
  'spacer',
  'note',
  'divider',
  'share',
  'faq',
  'overview',
  'steps',
  'photos',
  'countdown',
  'callout',
  'lineup',
  'stats',
  'compare',
  'voices',
  'logos',
  'schedule',
];

/**
 * LP の部品の見本を付ける選択肢の value。部品の種類だけだと、置く画像やロゴを聞くほかの質問の値
 * （image・logo・text など）と紛れるので、前置きを付けて区別する（docs/specs/lp-part-choice-samples.md）
 */
const PREFIX = 'lpblock-';

/** 選択肢の value が指す部品の種類。部品の見本の選択肢でなければ undefined */
export function sampleLpPart(value: string): NewBlockType | undefined {
  return LP_PART_TYPES.find((type) => value === PREFIX + type);
}

/** 見本の画像。public/ から配る */
export const lpPartSampleImage = (type: NewBlockType) => `/lp-parts/${type}.jpg`;
