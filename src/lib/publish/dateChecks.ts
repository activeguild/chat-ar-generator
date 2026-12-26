import type { ArConfig } from '../ar/config';
import { COUNTDOWN_AT_NAME, evened, OVERVIEW_NAME, pageTexts } from './pageTexts';

const DAY_MS = 86_400_000;
/** 日本時間と UTC の差。夏時間は無い */
const JST_OFFSET_MS = 9 * 3_600_000;
const WEEKDAYS = '日月火水木金土';
/** 過ぎてから、終わったばかりの催しとも読む日数（docs/specs/publish-date-check.md の決定 3） */
const RECENT_DAYS = 120;
/** うるう日が次に来るまでの最大の年数（2096 年の次は 2104 年） */
const LEAP_GAP_YEARS = 8;
const YEAR_DAYS = 366;
/** 令和 1 年 = 2019 年 */
const REIWA_START = 2018;

/** 1970-01-01 からの日数。時刻を持たせず、日付だけを比べる */
type Day = number;
type Found = { day: Day; end: number };

const dayOf = (year: number, month: number, date: number): Day =>
  Date.UTC(year, month - 1, date) / DAY_MS;
const partsOf = (day: Day) => {
  const at = new Date(day * DAY_MS);
  return { year: at.getUTCFullYear(), month: at.getUTCMonth() + 1, date: at.getUTCDate() };
};
const weekdayOf = (day: Day) => WEEKDAYS[new Date(day * DAY_MS).getUTCDay()] as string;

function exists(year: number, month: number, date: number): boolean {
  const back = partsOf(dayOf(year, month, date));
  return back.month === month && back.date === date;
}

const nameOf = (day: Day) => {
  const { year, month, date } = partsOf(day);
  return `${year}年${month}月${date}日`;
};

/**
 * 日付の形。「5日」だけの形（続きの日）と「12/31」は、前後の条件が合うものだけを日付とみなす。
 * 「10日間」「5日目」は日数・順番
 */
const DATE = new RegExp(
  [
    '(?:(?:(?<year>\\d{4})|令和 ?(?<reiwa>元|\\d{1,2})) ?年 ?)?(?<month>\\d{1,2}) ?月 ?(?<date>\\d{1,2}) ?日(?![間目前後])',
    '(?<![\\d/.-])(?<isoYear>\\d{4})(?<mark>[/.-])(?<isoMonth>\\d{1,2})\\k<mark>(?<isoDate>\\d{1,2})(?![\\d/.-])',
    '(?<![\\d/.-])(?<slashMonth>\\d{1,2})/(?<slashDate>\\d{1,2})(?![\\d/.-])',
    '(?<=[〜~\\-–—・、]|から) ?(?<onlyDate>\\d{1,2}) ?日(?![間目前後])',
  ].join('|'),
  'g',
);
/** 日付のすぐ後の曜日。「（日本時間）」「（土日のみ）」は曜日とみなさない */
const WEEKDAY =
  /^(?: ?\( ?([日月火水木金土])(?:曜日?)?(?:[ ・/,、]?(?:祝日?|休日?|振休))? ?\)|([日月火水木金土])曜)/;
/** 終わりの書かれていない期間。「10:00〜17:00」は時間の幅なので、終わりが書かれている */
const OPEN_ENDED =
  /^ ?(?:\d{1,2}(?::\d{2}|時(?:\d{1,2}分|半)?))? ?(?:[〜~]|から|より|以降)(?! ?\d)/;
/** 過ぎていて当たり前の日付の項目 */
const PAST_BY_NATURE = /開始|発売|設立|創業|創立|竣工|オープン|開店|公開日|誕生/;

const PAST_NOTE = '過ぎた日付です。終わった催しのままになっていないか確かめてください';
const COUNTDOWN_NOTE =
  'この日時は過ぎています。ページには残りの日数が出ず、過ぎた後の文だけが出ます';

const todayOf = (now: number): Day => Math.floor((now + JST_OFFSET_MS) / DAY_MS);

const exactDay = (year: number, month: number, date: number): Day | null =>
  exists(year, month, date) ? dayOf(year, month, date) : null;

/** from の日以降で、月と日が合ういちばん早い日。暦に無い日付なら null */
function nextDay(from: Day, month: number, date: number): Day | null {
  const { year } = partsOf(from);
  return (
    Array.from({ length: LEAP_GAP_YEARS + 1 }, (_, i) => exactDay(year + i, month, date)).find(
      (day) => day !== null && day >= from,
    ) ?? null
  );
}

/** 前の日付から続けて読んだ日。1 年以上先なら、続きとは読まない（「2027年2月27日〜2月29日」） */
function followingDay(previous: Day, month: number, date: number): Day | null {
  const day = nextDay(previous, month, date);
  return day !== null && day - previous <= YEAR_DAYS ? day : null;
}

/** 過ぎてから RECENT_DAYS 日以内の、月と日が合う日 */
function recentDay(today: Day, month: number, date: number): Day | null {
  const day = nextDay(today - RECENT_DAYS, month, date);
  return day !== null && day < today ? day : null;
}

/** 文の中で前に読んだ日付。dated は、年が書いてあったか（書いてある日付から続けて読んだか） */
type Previous = { day: Day; dated: boolean };
/** 書いてある日付。year と weekday は、書いていなければ undefined */
type Written = {
  year: number | undefined;
  month: number;
  date: number;
  weekday: string | undefined;
};

/** いつの日付か（決め方は docs/specs/publish-date-check.md の「日付の読み方」）。暦に無い日付なら null */
function resolve(written: Written, previous: Previous | null, today: Day): Day | null {
  const { year, month, date, weekday } = written;
  if (year !== undefined) return exactDay(year, month, date);
  const following = previous === null ? null : followingDay(previous.day, month, date);
  if (previous?.dated === true) return following;
  const next = nextDay(today, month, date);
  const candidates = [following, recentDay(today, month, date), next].filter((d) => d !== null);
  if (weekday === undefined) return candidates[0] ?? null;
  return candidates.find((day) => weekdayOf(day) === weekday) ?? following ?? next;
}

type Groups = Record<string, string | undefined>;

function yearOf({ year, isoYear, reiwa }: Groups): number | undefined {
  if (reiwa !== undefined) return REIWA_START + (reiwa === '元' ? 1 : Number(reiwa));
  const written = year ?? isoYear;
  return written === undefined ? undefined : Number(written);
}

const readWritten = (g: Groups, weekday: string | undefined): Written => ({
  year: yearOf(g),
  month: Number(g.month ?? g.isoMonth ?? g.slashMonth),
  date: Number(g.date ?? g.isoDate ?? g.slashDate),
  weekday,
});

/** 文の中の日付（年の無いものは、いつの日付かを決めて）と、おかしい日付の知らせ */
function readDates(source: string, today: Day): { text: string; found: Found[]; notes: string[] } {
  const text = evened(source);
  const found: Found[] = [];
  const notes = new Set<string>();
  let previous = null as Previous | null;

  for (const match of text.matchAll(DATE)) {
    const groups = match.groups as Groups;
    const end = match.index + match[0].length;
    const after = WEEKDAY.exec(text.slice(end));
    const weekday = after?.[1] ?? after?.[2];
    if (groups.slashMonth !== undefined && weekday === undefined) continue;

    let written = readWritten(groups, weekday);
    let missing = written.year === undefined ? '' : `${written.year}年`;
    if (groups.onlyDate !== undefined) {
      const date = Number(groups.onlyDate);
      const before = previous && partsOf(previous.day);
      // 続きの日は、前の日付と同じ月。前の日より小さい数は、どの月か決められない
      if (before === null || date <= before.date) continue;
      written = { ...before, date, weekday };
      missing = '';
    }
    const day = resolve(written, previous, today);
    if (day === null) {
      notes.add(`${missing}${written.month}月${written.date}日という日付はありません`);
      continue;
    }
    if (weekday !== undefined && weekdayOf(day) !== weekday) {
      notes.add(`${nameOf(day)}は${weekdayOf(day)}曜日です。日付か曜日が違っているかもしれません`);
    }
    const hasYear = groups.onlyDate === undefined && written.year !== undefined;
    previous = { day, dated: hasYear || previous?.dated === true };
    found.push({ day, end: end + (after?.[0].length ?? 0) });
  }
  return { text, found, notes: [...notes] };
}

/** 日付と曜日の食い違いと、暦に無い日付 */
export const dateNotes = (text: string, now: number): string[] =>
  readDates(text, todayOf(now)).notes;

/** 開催概要の 1 行が、終わった催しのままかもしれないか */
function isOver(label: string, value: string, today: Day): boolean {
  if (PAST_BY_NATURE.test(label)) return false;
  const { text, found } = readDates(value, today);
  const last = found.reduce<Found | null>((a, b) => (a === null || b.day >= a.day ? b : a), null);
  if (last === null || last.day >= today) return false;
  const { year, month, date } = partsOf(today);
  return last.day >= dayOf(year - 2, month, date) && !OPEN_ENDED.test(text.slice(last.end));
}

const DATE_TIME = /^(\d+)年(\d+)月(\d+)日（.）(\d+):(\d+)/;

/** 一覧に出す「2026年12月31日（木）18:00（日本時間）」が過ぎているか */
function isPassed(shown: string, now: number): boolean {
  const [, year, month, date, hour, minute] = (DATE_TIME.exec(shown) as RegExpExecArray).map(
    Number,
  ) as [number, number, number, number, number, number];
  return Date.UTC(year, month - 1, date, hour, minute) - JST_OFFSET_MS <= now;
}

/** 日付のおかしい文。heading と index は、pageTexts のまとまりの見出しと、その中の番号 */
export type DateMark = { heading: string; index: number; notes: string[] };

/**
 * 書き出した文のうち、過ぎた日時・日付に合わない曜日・暦に無い日付のある文（docs/specs/publish-date-check.md）。
 * now はサーバーの時計で渡す（画面の端末の時計では判定しない）
 */
export function dateMarks(config: ArConfig, now: number): DateMark[] {
  const today = todayOf(now);
  return pageTexts(config).flatMap(({ heading, items }) =>
    items.flatMap(({ name, text }, index) => {
      const notes = dateNotes(text, now);
      if (name === COUNTDOWN_AT_NAME && isPassed(text, now)) notes.unshift(COUNTDOWN_NOTE);
      if (name.startsWith(OVERVIEW_NAME) && isOver(name.slice(OVERVIEW_NAME.length), text, today)) {
        notes.unshift(PAST_NOTE);
      }
      return notes.length === 0 ? [] : [{ heading, index, notes }];
    }),
  );
}
