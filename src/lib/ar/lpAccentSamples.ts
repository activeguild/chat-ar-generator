import { LP_BUTTON_MOTIONS, LP_HEADING_MARKS, type Lp } from '../ar360/config';

/**
 * LP の見出しの飾り・開始ボタンの動きの見本を付ける選択肢の前置き。marker・none のような値だけでは
 * 何の質問か分からず、none はどちらにもあるので、前置きを分ける（docs/specs/lp-accent-choice-samples.md）
 */
const HEADING_PREFIX = 'lphead-';
const BUTTON_PREFIX = 'lpgo-';

export const LP_ACCENT_PREFIXES = [HEADING_PREFIX, BUTTON_PREFIX];

/** field は書き出す設定の項目 */
type LpAccentSample = { field: 'lp.headingMark' | 'lp.buttonMotion'; accent: string };

/** 選択肢の value が指す見出しの飾りか開始ボタンの動き。その見本の選択肢でなければ undefined */
export function sampleLpAccent(value: string): LpAccentSample | undefined {
  const mark = LP_HEADING_MARKS.find((m) => value === HEADING_PREFIX + m);
  if (mark !== undefined) return { field: 'lp.headingMark', accent: mark };
  const motion = LP_BUTTON_MOTIONS.find((m) => value === BUTTON_PREFIX + m);
  return motion && { field: 'lp.buttonMotion', accent: motion };
}

/** 編集画面の見本に使う、前置きの付いた値（docs/specs/lp-editor-style-samples.md） */
export const headingMarkSample = (mark: NonNullable<Lp['headingMark']>) => HEADING_PREFIX + mark;
export const buttonMotionSample = (motion: NonNullable<Lp['buttonMotion']>) =>
  BUTTON_PREFIX + motion;
