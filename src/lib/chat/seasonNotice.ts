import { type ArConfig, isImageTracking } from '../ar/config';
import { PART_PREFIX, SCENE_PREFIX, sampleSeason } from '../ar/seasonSamples';
import { panoramaLpName } from '../ar360/editing';
import type { Question } from '../projects/types';

// 環境音は同意をもらってから付ける。Claude への指示だけでは伝え忘れるので、質問の文にはサーバーが足す
// （docs/specs/season-choice-samples.md の R5）
const SOUND = '季節に合う音も流れます。';
const PART_PICTURE = '絵は演出の例で、かざす画像は変わりません。';
const LP_BACKGROUND = '開始画面の背景も、同じ景色に変わります。';

const askedSeason = (question: Question) =>
  question.options.flatMap((o) => sampleSeason(o.value) ?? []).at(0);

/**
 * もう一方の AR の種類の見本を出そうとしていたら、Claude に返す文。
 * そのまま出すと、いまの AR に無い絵と設定を選ばせてしまう（docs/specs/season-choice-samples.md の R2）
 */
export function refuseSeason(question: Question, config: ArConfig | null): string | null {
  const sample = askedSeason(question);
  if (sample === undefined || config === null) return null;
  const parts = isImageTracking(config);
  if (sample.parts === parts) return null;
  return `いまの AR は${parts ? '画像トラッキング' : ' 360 度'}です。季節・行事の選択肢の value は ${parts ? PART_PREFIX : SCENE_PREFIX} で始めてください。`;
}

/** 季節・行事の見本の質問に、選ぶと一緒に変わる物を足す。ほかの質問はそのまま返す */
export function tellSeason(question: Question, config: ArConfig | null): Question {
  const sample = askedSeason(question);
  if (sample === undefined) return question;
  const showsScene =
    config !== null && !isImageTracking(config) && panoramaLpName(config.lp) !== null;
  const told = SOUND + (sample.parts ? PART_PICTURE : showsScene ? LP_BACKGROUND : '');
  return { ...question, text: `${question.text} ${told}` };
}
