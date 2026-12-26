import { FOUND_LIGHTS, type FoundLight } from './config';

/** 見つけたときの光の見本を付ける選択肢の前置き。frame は写真の枠にもあり、値だけでは何の質問か分からない（docs/specs/found-light-choice-samples.md の決定 1） */
export const FOUND_LIGHT_PREFIX = 'foundlight-';

/** 選択肢の value が指す見つけたときの光。その見本の選択肢でなければ undefined */
export const sampleFoundLight = (value: string): FoundLight | undefined =>
  FOUND_LIGHTS.find((light) => value === FOUND_LIGHT_PREFIX + light);
