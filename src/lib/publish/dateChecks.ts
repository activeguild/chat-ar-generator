import type { ArConfig } from '../ar/config';
import { COUNTDOWN_AT_NAME, evened, OVERVIEW_NAME, pageTexts } from './pageTexts';

const DAY_MS = 86_400_000;
/** 日本時間と UTC の差。夏時間は無い */
const JST_OFFSET_MS = 9 * 3_600_000;
const WEEKDAYS = '日月火水木金土';
/** 過ぎてから、終わったばかりの催しとも読む日数（docs/specs/publish-date-check.md の決定 3） */
const RECENT_DAYS = 120;
const YEAR_DAYS = 366;
/** 1 年後の同じ日を含まない長さ。含めると、曜日が 1 つずれた書き間違いが、1 年後の正しい日付に読める */
const WITHIN_YEAR_DAYS = 364;
const HALF_YEAR_DAYS = 183;
const LEAP_YEAR = 2028;
/** うるう日が次に来るまでの最大の日数（2096 年の次は 2104 年） */
const LEAP_GAP_DAYS = 8 * YEAR_DAYS;

/** 1970-01-01 からの日数。時刻を持たせず、日付だけを比べる */
type Day = number;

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

/** 元号の 1 年の前の年 */
const ERAS: Record<string, number> = { 明治: 1867, 大正: 1911, 昭和: 1925, 平成: 1988, 令和: 2018 };

/**
 * 日付の形。どれも読めたものだけを使い、読めない年（「毎年」「三十年」）の付いた月日は日付とみなさない。
 * 「12/31」と「5日」は、ほかの物（分数・日数）と見分けられる所にあるものだけを使う（readWritten）
 */
const DATE = new RegExp(
  [
    `(?:(?:(?<year>\\d{4})|(?<era>${Object.keys(ERAS).join('|')}) ?(?<eraYear>元|\\d{1,2})) ?年 ?|(?<!\\d|年 ?))(?<month>\\d{1,2}) ?月 ?(?<date>\\d{1,2}) ?日(?![間目前後])`,
    '(?<![\\d/.])(?<numYear>\\d{4})(?<mark>[/.])(?<numMonth>\\d{1,2})\\k<mark>(?<numDate>\\d{1,2})(?!\\d|[/.]\\d)',
    '(?<![\\d-])(?<isoYear>\\d{4})-(?<isoMonth>\\d{1,2})-(?<isoDate>\\d{1,2})(?![\\d-])',
    '(?<![\\d/.])(?<slashMonth>\\d{1,2})/(?<slashDate>\\d{1,2})(?!\\d|[/.]\\d)',
    '(?<!\\d)(?<onlyDate>\\d{1,2}) ?日(?![間目前後])',
  ].join('|'),
  'g',
);
/** 日付のすぐ後の曜日。「（日本時間）」「（土日のみ）」は曜日とみなさない */
const WEEKDAY =
  /^(?: ?\( ?([日月火水木金土])(?:曜日?)?(?:[ ・/,、]?(?:祝日?|休日?|振休))? ?\)|([日月火水木金土])曜日?)/;
const TIME = '(?:午前|午後|AM|PM)? ?\\d{1,2}(?::\\d{2}|時(?:\\d{1,2}分|半)?) ?(?:AM|PM)?';
/** 期間の始まり。日付のすぐ後（時刻の後も含む）の「〜」など */
const FROM = `^ ?(?:${TIME})? ?(?:[〜~\\-–—]|から|より|以降)`;
/** 前の日付との間がこれだけなら、期間の終わり */
const RANGE = new RegExp(`${FROM}[\\s、]*$`, 'i');
/** 前の日付との間がこれだけなら、並べて書いた日付 */
const LIST = new RegExp(`^ ?(?:${TIME}(?: ?[〜~\\-–—] ?${TIME})?)? ?[・、]\\s*$`, 'i');
/** 終わりの日を読めない期間。「10:00〜17:00」は時間の幅なので、読めている */
const OPEN_ENDED = new RegExp(`${FROM}(?! ?${TIME})`, 'i');
/** 読めなかった日付（「翌年1月10日」「次は27日」など） */
const UNREAD = /\d ?月|\d ?日(?![間目前後])|\d\/\d/;
/** 過ぎていて当たり前の日付の項目 */
const PAST_BY_NATURE = /開始|発売|設立|創業|創立|竣工|オープン|開店|公開日|誕生/;

const PAST_NOTE = '過ぎた日付です。終わった催しのままになっていないか確かめてください';
const COUNTDOWN_NOTE =
  'この日時は過ぎています。ページには残りの日数が出ず、過ぎた後の文だけが出ます';

const todayOf = (now: number): Day => Math.floor((now + JST_OFFSET_MS) / DAY_MS);

type Groups = Record<string, string | undefined>;
/** 文に書いてある日付。start・end は文の中の位置（end は曜日の後） */
type Written = {
  /** 書いてある年。無ければ null */
  year: number | null;
  month: number;
  date: number;
  weekday: string | undefined;
  /** 「〜」で前の日付から続く、期間の終わり */
  ranged: boolean;
  start: number;
  end: number;
};

function yearOf({ year, numYear, isoYear, era, eraYear }: Groups): number | null {
  if (era !== undefined) return (ERAS[era] as number) + (eraYear === '元' ? 1 : Number(eraYear));
  const written = year ?? numYear ?? isoYear;
  return written === undefined ? null : Number(written);
}

/** 品番などの、日付としてあり得ない数字の並び。「13月1日」のような日付の書き間違いとは分ける */
const isCode = (year: number | null, month: number, date: number) =>
  (year !== null && (year < 1900 || year > 2100)) ||
  month < 1 ||
  month > 12 ||
  date < 1 ||
  date > 31;

function readWritten(text: string): Written[] {
  const all: Written[] = [];
  for (const match of text.matchAll(DATE)) {
    const g = match.groups as Groups;
    const start = match.index;
    const bare = start + match[0].length;
    const after = WEEKDAY.exec(text.slice(bare));
    const weekday = after?.[1] ?? after?.[2];
    const before = all.at(-1);
    const gap = before === undefined ? null : text.slice(before.end, start);
    const ranged = gap !== null && RANGE.test(gap);
    const at = { weekday, ranged, start, end: bare + (after?.[0].length ?? 0) };

    if (g.onlyDate !== undefined) {
      const date = Number(g.onlyDate);
      // 続きの日は、前の日付と同じ月。前の日より小さい数は、どの月か決められない
      if (before !== undefined && gap !== null && (ranged || LIST.test(gap)) && date > before.date)
        all.push({ ...at, year: before.year, month: before.month, date });
      continue;
    }
    const year = yearOf(g);
    const month = Number(g.month ?? g.numMonth ?? g.isoMonth ?? g.slashMonth);
    const date = Number(g.date ?? g.numDate ?? g.isoDate ?? g.slashDate);
    // 「12/31」は、曜日が続くか、期間の終わりのときだけ（分数と見分けられないため）
    if (g.slashMonth !== undefined && weekday === undefined && !ranged) continue;
    if (g.month === undefined && isCode(year, month, date)) continue;
    all.push({ ...at, year, month, date });
  }
  return all;
}

const exactDay = (year: number, month: number, date: number): Day | null =>
  exists(year, month, date) ? dayOf(year, month, date) : null;

/** 月と日が合う日のうち、from から to まで（両端を含む） */
function daysBetween(from: Day, to: Day, { month, date }: Written): Day[] {
  const first = partsOf(from).year;
  return Array.from({ length: partsOf(to).year - first + 1 }, (_, i) =>
    exactDay(first + i, month, date),
  ).filter((day) => day !== null && day >= from && day <= to) as Day[];
}

const fits = (day: Day, { weekday }: Written) =>
  weekday === undefined || weekdayOf(day) === weekday;

/**
 * 隣に書いてある日付（base）から、年の無い日付を読む。step は、base の後ろ（1）か前（-1）に書いてあるか。
 * 曜日の合う日のうち base に近い日。どれも合わなければ、base に近い日
 */
function besideDay(base: Day, written: Written, step: 1 | -1, ranged: boolean): Day | null {
  if (written.year !== null) return exactDay(written.year, written.month, written.date);
  const onward = WITHIN_YEAR_DAYS;
  const back = ranged ? 0 : HALF_YEAR_DAYS;
  const [before, after] = step === 1 ? [back, onward] : [onward, back];
  const near = daysBetween(base - before, base + after, written).sort(
    (a, b) => Math.abs(a - base) - Math.abs(b - base),
  );
  return near.find((day) => fits(day, written)) ?? near[0] ?? null;
}

/** at 番目の日付を base と決めて、残りを前と後ろへ順に読む。暦に無い日付は null */
function readFrom(all: Written[], at: number, base: Day): (Day | null)[] {
  const days: (Day | null)[] = all.map(() => null);
  days[at] = base;
  for (const step of [1, -1] as const) {
    let beside = base;
    for (let i = at + step; i >= 0 && i < all.length; i += step) {
      const ranged = (all[step === 1 ? i : i + 1] as Written).ranged;
      const day = besideDay(beside, all[i] as Written, step, ranged);
      days[i] = day;
      beside = day ?? beside;
    }
  }
  return days;
}

/**
 * いつの日付か（決め方は docs/specs/publish-date-check.md の「日付の読み方」）。暦に無い日付は null。
 * 迷うときは、おかしくないほうに読む（正しい日付に印を付けると、作る人が正しい日付を直してしまう）
 */
function resolve(all: Written[], today: Day): (Day | null)[] {
  const anchor = all.findIndex((w) => w.year !== null && exists(w.year, w.month, w.date));
  if (anchor !== -1) {
    const { year, month, date } = all[anchor] as Written & { year: number };
    return readFrom(all, anchor, dayOf(year, month, date));
  }
  // どの年でも暦に無い日付は、起点にしない
  const at = all.findIndex((w) => w.year === null && exists(LEAP_YEAR, w.month, w.date));
  if (at === -1) return all.map(() => null);
  const first = all[at] as Written;
  const next = daysBetween(today, today + LEAP_GAP_DAYS, first)[0] as Day;
  const readings = [...daysBetween(today - 2 * YEAR_DAYS, today - 1, first), next]
    .map((base) => ({ base, days: readFrom(all, at, base) }))
    // 終わってから長く経った読み方は、前の年の曜日を書き写した間違いと見分けられない
    .filter(({ days }) => Math.max(...days.map((d) => d ?? 0)) >= today - RECENT_DAYS)
    .map(({ base, days }) => ({
      days,
      misfits: days.filter((day, i) => day === null || !fits(day, all[i] as Written)).length,
      distance: Math.abs(base - today),
    }))
    .sort((a, b) => a.misfits - b.misfits || a.distance - b.distance);
  return (readings[0] as { days: (Day | null)[] }).days;
}

/** 日付と曜日の食い違いと、暦に無い日付 */
export function dateNotes(source: string, now: number): string[] {
  const all = readWritten(evened(source));
  const notes = resolve(all, todayOf(now)).flatMap((day, i) => {
    const written = all[i] as Written;
    if (day === null) {
      const year = written.year === null ? '' : `${written.year}年`;
      return [`${year}${written.month}月${written.date}日という日付はありません`];
    }
    return fits(day, written)
      ? []
      : [`${nameOf(day)}は${weekdayOf(day)}曜日です。日付か曜日が違っているかもしれません`];
  });
  return [...new Set(notes)];
}

/** 開催概要の 1 行が、終わった催しのままかもしれないか。終わりの日を読み切れない書き方では、知らせない */
function isOver(label: string, value: string, today: Day): boolean {
  if (PAST_BY_NATURE.test(label)) return false;
  const text = evened(value);
  const all = readWritten(text);
  const open = all.some(
    ({ end }, i) => all[i + 1]?.ranged !== true && OPEN_ENDED.test(text.slice(end)),
  );
  const rest = all.reduceRight((left, w) => `${left.slice(0, w.start)} ${left.slice(w.end)}`, text);
  const days = resolve(all, today).filter((day) => day !== null);
  if (days.length === 0 || open || UNREAD.test(rest)) return false;
  const last = Math.max(...days);
  const { year, month, date } = partsOf(today);
  return last < today && last >= dayOf(year - 2, month, date);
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
