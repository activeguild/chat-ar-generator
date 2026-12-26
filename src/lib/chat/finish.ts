import type { ArConfig } from '../ar/config';
import type { ProjectRecord } from '../projects/store';
import type { Question } from '../projects/types';
import { ANSWER_MESSAGES, type Answer, formatAnswer, sampleAnswerNote } from './a2ui';
import { layoutMoveNote } from './layoutMove';

/** 「残りはお任せで仕上げる」を押したときの、吹き出しと質問の回答に出す文（docs/specs/chat-leave-rest.md） */
export const FINISH_TEXT = '残りはお任せで仕上げてください';

/** 押したときに Claude にだけ伝える指示。質問は、これを守らなくてもサーバーが断る（NO_MORE_QUESTIONS） */
export const FINISH_NOTE = `
（ユーザーは、この質問の答えていない所と、まだ決まっていないことを、すべてあなたに任せました。この返答では次のようにする:
- この回答で選んだこと・書いたことを反映し、残りは用途と体験に合うものをまとめて決めて、1 回で書き出す。もう十分に仕上がっていれば、書き出さなくてよい
- ユーザーが決めたこと・編集画面で直したことは変えない。先に同意が要る設定（環境音など）は、同意をもらったものだけを足す。用途に同意をもらっていない画像は使わない
- 名前・日付・期間・場所・料金・景品・URL などの事実は作らない。まだ届いていない画像・動画・声は頼まない。この回答で選んだものでも、足りない事実・素材があるものは入れずに、ほかを仕上げ、何があれば足せるかを伝える。素材は、用意ができたら声をかけてもらい、次の返答で送るためのカードを出すと伝える（チャット欄からの添付では使えない素材がある）
- AR の種類は、使わなくなるものを伝えたうえで切り替えに同意をもらっていて（この回答での同意も含む）、要る素材も届いているときだけ変える。それ以外で別の種類の型や種類が選ばれた・書かれたときは、いまの種類のままにし、次の返答で、使わなくなるものや要る素材を確かめてから切り替えると伝える
- ask_user は呼ばない。何をどう決めたかと、どれも後から変えられることを 2〜3 文で伝えて終える
次にユーザーが何かを送ったら、この決まりは終わりで、いつもどおり質問してよい）`;

/** 任された返答の中で質問を出そうとしたときに、Claude に返す文 */
export const NO_MORE_QUESTIONS =
  '質問は出していません。ユーザーは残りをすべて任せたので、この返答では質問も素材の依頼もできません。好みや見た目など、任されて決められることは自分で決めて書き出してください。事実・素材・同意・種類の切り替えの扱いは、ユーザーの回答と一緒に伝えた決まりのとおりにし（同意をもらったものは進めてよい）、足りないものがあれば、作らずに何が要るかを文で伝えてください。何をどう決めたかも伝えて終えてください。';

/**
 * 質問を断った後、Claude が何も言わずに終わったときに、代わりに出す締めの文。
 * 答える欄の無い質問の前置きだけが、会話の最後に残らないようにする。
 * 書き出したかは、失敗して再送した回では分からないので、文では触れない（書き出しの印は発言に付く）
 */
const FINISH_CLOSING =
  '残りの質問はここまでにしました。変えたいところがあれば、いつでも教えてください。';

/** 作りたいものを書いて始めた返答（docs/specs/start-from-idea.md）の中で質問を出そうとしたときに、Claude に返す文 */
export const NO_QUESTIONS_FOR_IDEA =
  '質問は出していません。ユーザーは作りたいものを書いて、足りない所をすべて任せたので、この返答では質問も型の提案も素材の依頼もできません。まだ書き出していなければ、書いていないことを自分で決めて書き出してください（文で聞いて終えない）。書き出していれば、何をどう決めたかと、後から変えられること、足りない事実・素材があれば何があれば足せるかを文で伝えて終えてください。';

/** まだ何も聞いていないとき。出してよいカードも伝える */
export const ONLY_QUESTIONS_FOR_IDEA = `${NO_QUESTIONS_FOR_IDEA}ただし、書き出す前に限り、次のどちらかのときだけ ask_user を呼べます。決めた画像にカメラをかざす AR を求められているとき、image: true・purpose: "target" でかざす画像を頼む。何を作りたいか読み取れないとき、questions に見出し「用途」「雰囲気」「オブジェクト」「機能」の 4 問をちょうどそろえて聞く。`;

/** かざす画像のカードを出したが、まだ届いていないとき。出し直してよいことも伝える */
export const TARGET_AGAIN_FOR_IDEA = `${NO_QUESTIONS_FOR_IDEA}ただし、ユーザーがかざす画像について質問しているなら、文で答えてから、image: true・purpose: "target" のカードだけは、もう 1 度だけ ask_user で出せます。`;

/** 書いた文から作って質問を断った後、Claude が何も言わずに終わったときに、代わりに出す締めの文 */
const IDEA_CLOSING = 'お任せで作りました。変えたいところがあれば、いつでも教えてください。';

/** かざす画像のカードを出せる回数 */
const MAX_TARGET_CARDS = 2;

const OPENING_LABELS = ['用途', '雰囲気', 'オブジェクト', '機能'];

/** 会話の最初にまとめて聞く 4 問のカードか */
function isOpening({ parts = [] }: Question): boolean {
  return (
    parts.length === OPENING_LABELS.length &&
    parts.every(({ label }) => OPENING_LABELS.includes(label))
  );
}

/** いまの返答が「残りはお任せで仕上げる」への返答か。再送でも変わらないように、最後の吹き出しで見る */
function leavesRest(timeline: ProjectRecord['timeline']): boolean {
  const last = timeline.findLast((t) => t.kind === 'user');
  return last?.kind === 'user' && last.text.split('\n').at(-1) === FINISH_TEXT;
}

/** 質問を断った後、Claude が何も言わずに終わったときの締めの文 */
export const closingText = (timeline: ProjectRecord['timeline']): string =>
  leavesRest(timeline) ? FINISH_CLOSING : IDEA_CLOSING;

/** 質問させない返答（残りはお任せ・書いた文から作る）で出そうとした質問（形が正しくなければ null）を断る文。出してよければ null */
export function refuseQuestion(
  { config, timeline, uploads }: Pick<ProjectRecord, 'config' | 'timeline' | 'uploads'>,
  question: Question | null,
): string | null {
  // 書いた文から作り始めた後の「残りはお任せ」は、いつも書き出した後
  if (config !== null) return leavesRest(timeline) ? NO_MORE_QUESTIONS : NO_QUESTIONS_FOR_IDEA;
  const target = question?.purpose === 'target';
  const cards = timeline.filter(
    (t) => t.kind === 'question' && t.question.purpose === 'target',
  ).length;
  if (cards === 0) {
    const allowed = target || (question !== null && isOpening(question));
    return allowed ? null : ONLY_QUESTIONS_FOR_IDEA;
  }
  // 画像の代わりに質問を書かれたときに出し直せるよう、届くまでにもう 1 度だけ通す（文を送るとカードは閉じる）
  const arrived = uploads.some((image) => image.target !== undefined);
  if (arrived || cards >= MAX_TARGET_CARDS) return NO_QUESTIONS_FOR_IDEA;
  return target ? null : TARGET_AGAIN_FOR_IDEA;
}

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
  const note =
    sampleAnswerNote(question.options, answer.choices) +
    layoutMoveNote(question, answer.choices, config);
  if (answer.finish !== true) {
    if (!formatted.ok) return formatted;
    return { ok: true, shown: formatted.text, sent: formatted.text + note };
  }
  if (!canFinish(question, config)) return { ok: false, error: ANSWER_MESSAGES.shape };
  if (!formatted.ok && formatted.error !== ANSWER_MESSAGES.empty) return formatted;
  const shown = formatted.ok ? `${formatted.text}\n${FINISH_TEXT}` : FINISH_TEXT;
  return { ok: true, shown, sent: shown + note + FINISH_NOTE };
}
