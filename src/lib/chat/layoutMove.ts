import { type ArConfig, isImageTracking } from '../ar/config';
import { sampleLayout } from '../ar/layoutSamples';
import type { Question } from '../projects/types';

// 「個別に指定」から型に変えると、手で置いた位置は戻せない。Claude への指示だけでは伝え忘れるので、
// 質問の文にはサーバーが足す（docs/specs/layout-choice-samples.md の R5）
const TOLD =
  'いまは物を 1 つずつ好きな場所に置いているので、並べ方を選ぶと、置いた場所が変わります。';

const isPlaced = (config: ArConfig | null): boolean =>
  config !== null && !isImageTracking(config) && config.layout.type === 'manual';

const picksLayout = (values: string[]) => values.some((v) => sampleLayout(v) !== undefined);

/** 並べ方の見本の質問に、手で置いた位置が変わることを足す。ほかの質問はそのまま返す */
export const tellLayoutMove = (question: Question, config: ArConfig | null): Question =>
  isPlaced(config) && picksLayout(question.options.map((o) => o.value))
    ? { ...question, text: `${question.text} ${TOLD}` }
    : question;

/** 並べ方の見本を選んだ答えに添える、手で置いた位置の扱い。選んでいない・手で置いていないなら空 */
export function layoutMoveNote(
  question: Question,
  choices: string[],
  config: ArConfig | null,
): string {
  if (!isPlaced(config) || !picksLayout(choices)) return '';
  return question.text.endsWith(TOLD)
    ? '\n（並べ方を変えると手で置いた位置が変わることは、質問の画面で伝えてある。もう一度確かめずに書き出してよい）'
    : '\n（質問を出した後に、ユーザーが編集画面で物を 1 つずつ置いた。並べ方を変えるとその位置が変わることをまだ伝えていないので、この返答では並べ方を変えずに、変えてよいかを文で確かめる）';
}
