import type { Lp } from './config';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** 日本時間と UTC の差。夏時間は無い */
const JST_OFFSET_MS = 9 * HOUR_MS;

/** 日本時間の日時（2026-12-31T18:00）の瞬間 */
const momentOf = (at: string) => Date.parse(`${at}:00+09:00`);

/** 瞬間を日本時間の 2026-12-31T18:00 の形にする */
const atOf = (moment: number) => new Date(moment + JST_OFFSET_MS).toISOString().slice(0, 16);

/** 新しく足したカウントダウンの日時。1 週間後の 10:00（日本時間） */
export const initialCountdownAt = (now: number): string =>
  `${atOf(now + 7 * DAY_MS).slice(0, 10)}T10:00`;

/** 2026年12月31日 18:00 */
function wording(at: string): string {
  const [date, time] = at.split('T') as [string, string];
  const [year, month, day] = date.split('-').map(Number);
  return `${year}年${month}月${day}日 ${time}`;
}

const countdownsOf = (lp: Lp | null) =>
  (lp?.blocks ?? []).filter((block) => block.type === 'countdown');

/**
 * カウントダウンの日時・見出しを新しく決めた・変えた書き出しで、Claude に返す文（変えていなければ空文字。
 * docs/specs/lp-countdown.md の R7）。Claude は今日の日付を知らず、年を間違えても気づけない
 */
export function countdownNotice(previous: Lp | null, next: Lp, now: number): string {
  // 日時だけで比べると、2 つの日時を入れ替えたときに気づけない
  const known = countdownsOf(previous);
  return countdownsOf(next)
    .filter(({ label, at }) => !known.some((old) => old.label === label && old.at === at))
    .map(({ label, at }) => {
      const left = momentOf(at) - now;
      const state =
        left <= 0
          ? 'もう過ぎています。LP には残りが出ず、過ぎた後の文（done）だけが出ます'
          : `あと ${Math.floor(left / DAY_MS)} 日と ${Math.floor((left % DAY_MS) / HOUR_MS)} 時間です`;
      return `カウントダウン「${label}」の日時は ${wording(at)}（日本時間）で、いま（${wording(atOf(now))}）から見ると、${state}。年・日付・時刻がユーザーの話と合っているかを確かめ、違っていれば直してもう一度書き出してください。`;
    })
    .join('');
}
