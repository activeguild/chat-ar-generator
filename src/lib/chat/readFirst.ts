import type { ArConfig } from '../ar/config';
import { countdownNotice } from '../ar360/countdown';
import { lpNotice } from './lpNotice';

const WAIT = '質問は出していません。先に書き出しの結果を読んでください。';
const COLOR =
  'LP の色を直して書き出し直してから、もう一度質問してください。ユーザーが指定した色なら変えずに、読みにくいことと代わりの色を伝えてから、もう一度質問してください。';
const COUNTDOWN =
  'カウントダウンの日時（年も）がユーザーの話と合っているかを確かめ、違っていれば直して書き出し直してから、もう一度質問してください。';

/** 読みにくい色（docs/specs/chat-lp-readable.md の R9）・カウントダウンの日時（lp-countdown.md の R8）を断る文 */
export const READ_COLOR_FIRST = WAIT + COLOR;
export const READ_COUNTDOWN_FIRST = WAIT + COUNTDOWN;

/**
 * 書き出しの結果を読む前に質問を出そうとしていたら、断る文を返す（出してよければ null）。質問を出すとそこで返答が終わり、
 * 直す前の LP をユーザーが見て、結果は次の発言まで Claude に届かない。before はその返答の始まりの設定。
 * 知らせたかではなく、いまの設定で見る（色を変えない・失敗した 2 回目の書き出しで、直したことにしない）
 */
export function readFirst(before: ArConfig | null, now: ArConfig | null): string | null {
  if (now === null) return null;
  const previous = before?.lp ?? null;
  const color = lpNotice(previous, now.lp) === '' ? '' : COLOR;
  const countdown = countdownNotice(previous, now.lp, Date.now()) === '' ? '' : COUNTDOWN;
  return color + countdown === '' ? null : WAIT + color + countdown;
}
