import { type ArConfig, isImageTracking } from '../ar/config';
import { countdownNotice } from '../ar360/countdown';
import { lpNotice } from './lpNotice';

const WAIT = '質問は出していません。先に書き出しの結果を読んでください。';
const FAILED =
  '書き出せていないので、誤りを直して書き出し直してから、もう一度質問してください。ユーザーに聞かないと直せない誤り（URL が分からない・素材がまだ届いていないなど）なら、書き出し直さずに、次の返答でそれを質問してください。';
const COLOR =
  'LP の色を直して書き出し直してから、もう一度質問してください。ユーザーが指定した色なら変えずに、読みにくいことと代わりの色を伝えてから、もう一度質問してください。';
const COUNTDOWN =
  'カウントダウンの日時（年も）がユーザーの話と合っているかを確かめ、違っていれば直して書き出し直してから、もう一度質問してください。';
const ON_PC =
  'かざす画像を見本から替えて target.showOnPc（true）を外したので、ユーザーが付けた・望んでいたものかを確かめ、そうなら true を書いて書き出し直してから、もう一度質問してください。分からなければ、その質問も一緒に聞いてください。';

/** 書き出しの失敗（lp-step-icons.md の R8）・読みにくい色（docs/specs/chat-lp-readable.md の R9）・カウントダウンの日時（lp-countdown.md の R8）・見本から替えて外した showOnPc（start-from-image-example.md の R4）を断る文 */
export const READ_FAILURE_FIRST = WAIT + FAILED;
export const READ_COLOR_FIRST = WAIT + COLOR;
export const READ_COUNTDOWN_FIRST = WAIT + COUNTDOWN;
export const READ_ON_PC_FIRST = WAIT + ON_PC;

/** この返答の書き出しで、サーバーが showOnPc を外したか（true が undefined になるのは、見本から替えて外したときだけ。やめると書いた後は false のまま。showOnPc.ts） */
const droppedOnPc = (before: ArConfig | null, now: ArConfig): boolean =>
  before !== null &&
  isImageTracking(before) &&
  isImageTracking(now) &&
  before.target.file !== now.target.file &&
  before.target.showOnPc === true &&
  now.target.showOnPc === undefined;

/**
 * 書き出しの結果を読む前に質問を出そうとしていたら、断る文を返す（出してよければ null）。質問を出すとそこで返答が終わり、
 * 直す前の LP をユーザーが見て、結果は次の発言まで Claude に届かない。before はその返答の始まりの設定、
 * failed はその返答の最後の書き出しが失敗したままか（前の返答の失敗は、結果を読み終えているので含めない）。
 * 知らせたかではなく、いまの設定で見る（色を変えない・失敗した 2 回目の書き出しで、直したことにしない）
 */
export function readFirst(
  before: ArConfig | null,
  now: ArConfig | null,
  failed: boolean,
): string | null {
  const failure = failed ? FAILED : '';
  if (now === null) return failed ? READ_FAILURE_FIRST : null;
  const previous = before?.lp ?? null;
  const color = lpNotice(previous, now.lp) === '' ? '' : COLOR;
  const countdown = countdownNotice(previous, now.lp, Date.now()) === '' ? '' : COUNTDOWN;
  const onPc = droppedOnPc(before, now) ? ON_PC : '';
  const reasons = failure + color + countdown + onPc;
  return reasons === '' ? null : WAIT + reasons;
}
