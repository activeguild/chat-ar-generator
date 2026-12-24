import type { ArConfig } from '../ar/config';
import type { Question } from '../projects/types';
import { ANSWER_MESSAGES, type Answer, formatAnswer, sampleAnswerNote } from './a2ui';

/** 「残りはお任せで仕上げる」を押したときの、吹き出しと質問の回答に出す文（docs/specs/chat-leave-rest.md） */
export const FINISH_TEXT = '残りはお任せで仕上げてください';

/** 押したときに Claude にだけ伝える指示。質問は、これを守らなくてもサーバーが断る（NO_MORE_QUESTIONS） */
export const FINISH_NOTE =
  '\n（ユーザーは、この質問の答えていない所と、まだ決まっていないことを、すべてあなたに任せました。この回答で選んだこと・書いたことがあれば、まずそのとおりにする（下の決まりと食い違うときも、この回答を優先する）。残りは、用途と体験に合うものをまとめて決め、1 回で書き出す。もう十分に仕上がっていれば、書き出さなくてよい。AR の種類は、この回答で変えると選んでいなければ変えない。画像トラッキングに変えると選んでいて、かざす画像がまだ無いときは、書き出さずに、画像の用意ができたら声をかけてもらうよう伝える（次の返答で画像のカードを出す）。ユーザーが決めたこと・編集画面で直したことは変えない。名前・日付・期間・場所・料金・景品・URL などの事実は作らず、それが要る部品は足さない。画像・動画・声は頼まず、用途に同意をもらっていない画像は使わない。先にユーザーの同意が要る設定（環境音など）は、同意をもらっていなければ足さない。この返答では ask_user を呼ばず、何をどう決めたかと、どれも後から変えられることを 2〜3 文で伝えて終える。次にユーザーが何かを送ったら、この決まりは終わりで、いつもどおり質問してよい）';

/** 任された返答の中で質問を出そうとしたときに、Claude に返す文 */
export const NO_MORE_QUESTIONS =
  '質問は出していません。ユーザーは残りをすべて任せたので、この返答では質問できません。決まっていないことは自分で決めて書き出し、何をどう決めたかと、後から変えられることを文で伝えて終えてください。';

/** 残りを任せられる質問か。用途と型が決まって 1 度書き出した後の、画像・動画・声のカードではない質問だけ */
export const canFinish = (question: Question, config: ArConfig | null): boolean =>
  config !== null && !question.image;

type ResolvedAnswer =
  /** shown は画面に出す回答、sent は Claude に渡す回答 */
  { ok: true; shown: string; sent: string } | { ok: false; error: string };

/** 質問への回答を、画面に出す文と Claude に渡す文にする */
export function resolveAnswer(
  question: Question,
  answer: Omit<Answer, 'questionId'>,
  config: ArConfig | null,
): ResolvedAnswer {
  const formatted = formatAnswer(question, answer);
  const note = sampleAnswerNote(question.options, answer.choices);
  if (answer.finish !== true) {
    if (!formatted.ok) return formatted;
    return { ok: true, shown: formatted.text, sent: formatted.text + note };
  }
  if (!canFinish(question, config)) return { ok: false, error: ANSWER_MESSAGES.shape };
  if (!formatted.ok && formatted.error !== ANSWER_MESSAGES.empty) return formatted;
  const shown = formatted.ok ? `${formatted.text}\n${FINISH_TEXT}` : FINISH_TEXT;
  return { ok: true, shown, sent: shown + note + FINISH_NOTE };
}
