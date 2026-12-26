import type { ArConfig } from '../ar/config';
import { COUNTDOWN_AT_NAME, evened, OVERVIEW_NAME, pageTexts } from './pageTexts';

const DAY_MS = 86_400_000;
/** 日本時間と UTC の差。夏時間は無い */
const JST_OFFSET_MS = 9 * 3_600_000;
const WEEKDAYS = '日月火水木金土';
/** 過ぎてから、終わったばかりの催しとも読む日数（docs/specs/publish-date-check.md の決定 3） */
const RECENT_DAYS = 120;
const LEAP_YEAR = 2028;
const COMMON_YEAR = 2027;
/** うるう日が次に来るまでの最大の年数（2096 年の次は 2104 年） */
const LEAP_GAP_YEARS = 8;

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
    `(?:(?:(?<year>\\d{4})|(?<era>${Object.keys(ERAS).join('|')}) ?(?<eraYear>元|\\d{1,2})) ?年 ?|(?<!\\d|年 ?|(?<![\\d-])(?:19|20)\\d{2} ))(?<month>\\d{1,2}) ?月 ?(?<date>\\d{1,2}) ?日(?![間目前後]|以[内上])`,
    '(?<![\\d/.])(?<numYear>\\d{4})(?<mark>[/.])(?<numMonth>\\d{1,2})\\k<mark>(?<numDate>\\d{1,2})(?!\\d|[/.]\\d)',
    '(?<![\\d-])(?<isoYear>\\d{4})-(?<isoMonth>\\d{1,2})-(?<isoDate>\\d{1,2})(?![\\d-])',
    '(?<!\\d|[/.]|第 ?)(?<slashMonth>\\d{1,2})/(?<slashDate>\\d{1,2})(?!\\d|[/.]\\d)',
    '(?<!\\d)(?<onlyDate>\\d{1,2}) ?日(?![間目前後]|以[内上])',
  ].join('|'),
  'g',
);
/** 日付のすぐ後の曜日。「（日本時間）」「（土日のみ）」は曜日とみなさない。「（月休）」は定休日かもしれないので、読み飛ばして曜日は見ない */
const WEEKDAY =
  /^(?: ?\( ?([日月火水木金土])(?:曜日?)?(?:[ ・/,、]?(?:祝日?|振休)|[ ・/,、]休日?)? ?\)| ?\( ?[日月火水木金土](?:曜日?)?休日? ?\)|([日月火水木金土])曜日?)/;
const TIME = '(?:午前|午後|AM|PM)? ?\\d{1,2}(?::\\d{2}|時(?:\\d{1,2}分|半)?) ?(?:AM|PM)?';
/** 前の日付との間がこれだけなら、期間の終わり。「から、」の先は、別の日付（休み・締切）のことが多い */
const RANGE = new RegExp(`^ ?(?:${TIME})? ?(?:[〜~\\-–—]|から|より)\\s*$`, 'i');
/** 前の日付との間がこれだけなら、並べて書いた日付 */
const LIST = new RegExp(`^ ?(?:${TIME}(?: ?[〜~\\-–—] ?${TIME})?)? ?[・、] ?$`, 'i');
/** 「5日」だけの日付の後にあれば、日数ではない */
const UNTIL = /^ ?まで/;
const MARK_END = /[〜~\-–—]\s*$/;
const ONLY_DAY_END = /^ ?(?:$|[\s)、。]|まで)/;
const TIMES = new RegExp(`${TIME}(?: ?(?:[〜~\\-–—]|から) ?${TIME})?`, 'gi');
/**
 * 年らしい 4 桁の数字。電話番号・品番と、はっきり金額・人数・個数と分かるものだけを除く。
 * 「2028食品フェア」「2028 本の祭典」と見分けられないほかの書き方は、年とみなす（年と読めば、印は付かない側に倒れる）
 */
const FOUR_DIGITS =
  '(?<![\\d-]|¥ ?)(?:19|20)\\d{2}(?!\\d| ?円| ?名様|[名人個枚食本台](?:$|[\\s、。,・(\\p{Pe}]|限定))';
/** 日付として読めなかった年。これがあるときは、年の無い日付の年を決められない */
const UNREAD_YEAR = new RegExp(`${FOUR_DIGITS}|\\d ?年|元年|[来翌昨去今]年`, 'u');
/** 終わった催しの行に残っていてよい言葉。ほかの言葉（「スタート」「は休み」「3日間」など）が残れば、読み切れていない */
const PLAIN = /[\s・、,。()/]|まで|に|開催|開場|開演|終演|閉演|終了|閉幕|締切|予備日/g;
/** NFKC で数字になり、日付の数字とつながる丸数字など（「①5月3日」） */
const ENCLOSED = /[\u2460-\u24ff\u2776-\u2793\u3251-\u325f\u32b1-\u32bf]/g;
/** 催しの日付の項目。ほかの項目（開業・発売・完成など）の日付は、過ぎていて当たり前のことがある */
const EVENT_LABEL =
  /日時|日程|日にち|日付|期間|期限|会期|開催|公演|受付|申込|申し込み|締切|締め切り|とき/;
const PAST_BY_NATURE =
  /開始|発売|設立|創業|創立|竣工|オープン|OPEN|開店|開業|開館|開園|開校|誕生|結成|完成|リリース|撮影|更新|公開|配信|制作|開発/i;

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
  /** 「5日」だけを書いた、前の日付と同じ年・同じ月の日 */
  joined: boolean;
  /** 年の後に空白がある。「創業1950年 12月31日（木）まで」のように、年と月日が別の話かもしれない */
  loose: boolean;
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
    const end = bare + (after?.[0].length ?? 0);
    const ranged = gap !== null && RANGE.test(gap);
    const at = { weekday, ranged, joined: false, loose: /年 /.test(match[0]), start, end };

    if (g.onlyDate !== undefined) {
      if (before === undefined || gap === null) continue;
      const { year, month } = before;
      const date = Number(g.onlyDate);
      // 続きの日は、前の日付と同じ月。前の日より小さい数は、どの月か決められない
      if ((!ranged && !LIST.test(gap)) || date <= before.date) continue;
      // 日数（「2月10日〜30日程度」「2月10日から、30日返品保証」）と見分けられない、暦に無い日は見ない
      const dayLike =
        weekday !== undefined ||
        (date <= 31 && (MARK_END.test(gap) ? ONLY_DAY_END : UNTIL).test(text.slice(end)));
      if (!dayLike && !exists(year ?? COMMON_YEAR, month, date)) continue;
      all.push({ ...at, joined: true, loose: before.loose, year, month, date });
      continue;
    }
    const year = yearOf(g);
    const month = Number(g.month ?? g.numMonth ?? g.isoMonth ?? g.slashMonth);
    const date = Number(g.date ?? g.numDate ?? g.isoDate ?? g.slashDate);
    // 「12/31」は、「（木）」が続くか、期間の終わりのときだけ（分数や「第2/4土曜」と見分けられないため）
    if (g.slashMonth !== undefined && (after === null || after[2] !== undefined) && !ranged)
      continue;
    if (g.month === undefined && isCode(year, month, date)) continue;
    all.push({ ...at, year, month, date });
  }
  return all;
}

const daysIn = (years: number[], { month, date }: Written): Day[] =>
  years.filter((year) => exists(year, month, date)).map((year) => dayOf(year, month, date));

const fits = (day: Day | undefined, { weekday }: Written) =>
  day !== undefined && (weekday === undefined || weekdayOf(day) === weekday);

/**
 * 年の無い日付の候補。いつの日か分かっている日付（base）の前後 1 年にある日（多くて 2 日）で、近い順。
 * 1 年離れた同じ日は含めない（含めると、曜日が 1 つずれた書き間違いが、1 年後の正しい日付に読める）
 */
function around(base: Day, written: Written): Day[] {
  const { year, month, date } = partsOf(base);
  const later = written.month * 100 + written.date - (month * 100 + date);
  const years = later === 0 ? [year] : later > 0 ? [year - 1, year] : [year, year + 1];
  return daysIn(years, written).sort((a, b) => Math.abs(a - base) - Math.abs(b - base));
}

/**
 * それぞれの日付が、いつの日とあり得るか。暦に無い日付は空。曜日の合う日があればそれだけにし、
 * 無ければいちばん近い日だけにする。known は、いつの日か分かっている日付
 */
function readFrom(all: Written[], known: Map<number, Day>): Day[][] {
  const indexes = [...known.keys()];
  const read: Day[][] = [];
  all.forEach((written, i) => {
    const exact = known.get(i);
    if (exact !== undefined || written.year !== null) {
      read.push(exact === undefined ? [] : [exact]);
      return;
    }
    const at = indexes.findLast((k) => k < i) ?? (indexes[0] as number);
    const base = known.get(at) as Day;
    const previous = read[i - 1] ?? [];
    // 期間の終わりと、続けて書いた次の回は、前の日付から 1 年以内
    const following = previous.flatMap((day) => around(day, written).filter((d) => d >= day));
    const beside = around(base, written).filter(
      (day) => at !== i + 1 || !(all[at] as Written).ranged || day <= base,
    );
    const days = written.joined
      ? daysIn(
          previous.map((day) => partsOf(day).year),
          written,
        )
      : written.ranged && following.length > 0
        ? following
        : [...beside, ...following];
    const fitting = days.filter((day) => fits(day, written));
    read.push(fitting.length > 0 ? fitting : days.slice(0, 1));
  });
  return read;
}

/**
 * それぞれの日付が、いつの日とあり得るか（決め方は docs/specs/publish-date-check.md の「日付の読み方」）。
 * 迷うときは、おかしくないほうに読む（正しい日付に印を付けると、作る人が正しい日付を直してしまう）
 */
function resolve(all: Written[], today: Day): Day[][] {
  const known = new Map(
    all.flatMap((written, i) =>
      written.year === null ? [] : daysIn([written.year], written).map((day) => [i, day] as const),
    ),
  );
  if (known.size > 0) return readFrom(all, known);
  // どの年でも暦に無い日付は、起点にしない
  const at = all.findIndex((w) => w.year === null && exists(LEAP_YEAR, w.month, w.date));
  if (at === -1) return all.map(() => []);

  const { year } = partsOf(today);
  const years = Array.from({ length: LEAP_GAP_YEARS + 3 }, (_, i) => year - 2 + i);
  const bases = daysIn(years, all[at] as Written);
  const next = bases.findIndex((day) => day >= today);
  const readings = bases
    .slice(0, next + 1)
    .map((base) => ({ base, days: readFrom(all, new Map([[at, base]])) }))
    // 終わってから長く経った読み方は、前の年の曜日を書き写した間違いと見分けられない
    .filter(({ days }) => Math.max(...days.flat()) >= today - RECENT_DAYS)
    .map(({ base, days }) => ({
      days,
      misfits: days.filter(([day], i) => !fits(day, all[i] as Written)).length,
      distance: Math.abs(base - today),
    }))
    .sort((a, b) => a.misfits - b.misfits || a.distance - b.distance);
  return (readings[0] as { days: Day[][] }).days;
}

/** 読んだ日付（曜日と、期間の間の「〜」も）と時刻を除いた、残りの文 */
function restOf(text: string, all: Written[]): string {
  let rest = '';
  let end = 0;
  for (const written of all) {
    rest += written.ranged ? ' ' : `${text.slice(end, written.start)} `;
    end = written.end;
  }
  return (rest + text.slice(end)).replace(TIMES, ' ');
}

/** 年の無い日付の年を決められないか */
const isVague = (all: Written[], rest: string) =>
  UNREAD_YEAR.test(rest) ||
  all.some(({ year, month, date }) => year !== null && !exists(year, month, date));

const textOf = (source: string) => evened(source.replace(ENCLOSED, ' '));

const YEAR_ONLY = new RegExp(
  `(?<year>${FOUR_DIGITS})|(?<era>${Object.keys(ERAS).join('|')}) ?(?<eraYear>元|\\d{1,2}) ?年`,
  'gu',
);
/** 文に書いてある年。「2028」「令和10年」のような、月日の無いものも */
const yearsIn = (source: string) =>
  [...textOf(source).matchAll(YEAR_ONLY)].map((match) => yearOf(match.groups as Groups) as number);

/** 今日から見て、終わったばかりの日（あれば）と、これからのいちばん早い日 */
function nearToday(written: Written, today: Day): Day[] {
  const { year } = partsOf(today);
  const years = Array.from({ length: LEAP_GAP_YEARS + 2 }, (_, i) => year - 1 + i);
  const days = daysIn(years, written).filter((day) => day >= today - RECENT_DAYS);
  return days.slice(0, days.findIndex((day) => day >= today) + 1);
}

/** 日付と曜日の食い違いと、暦に無い日付。years は、ページのどこかに書いてある年 */
export function dateNotes(source: string, now: number, years: number[] = []): string[] {
  const text = textOf(source);
  const all = readWritten(text);
  const today = todayOf(now);
  const vague = isVague(all, restOf(text, all));
  const textYears = all.flatMap(({ year }) => (year === null ? [] : [year]));
  const isOld = (year: number) => year <= partsOf(today).year - 2;
  // 「創業1950年 12月31日（木）まで」のように、昔の年と今回の月日が並んでいるだけかもしれない
  const isStray = ({ year, loose }: Written) => year !== null && loose && isOld(year);
  const notes = resolve(all, today).flatMap(([day], i) => {
    const written = all[i] as Written;
    const { year, month, date, weekday } = written;
    if (vague && year === null && exists(LEAP_YEAR, month, date)) return [];
    // 始まりに年が書いてある期間の終わりは、その年から決まる。改行を挟むと、別の話（「12月20日は休み」）のことがある
    const start = written.ranged ? all[i - 1] : undefined;
    const settled =
      start !== undefined &&
      start.year !== null &&
      !isStray(start) &&
      !text.slice(start.end, written.start).includes('\n');
    if (weekday !== undefined && (year === null || isStray(written))) {
      // 同じ文の年とは別の年の日付（ほかの文にある年・昔の開店の日と並べた今回の日）かもしれない。
      // 1 年後の同じ日とも比べるのは、昔の日付だけと並べた文のとき
      const near = textYears.length > 0 && !settled ? nearToday(written, today) : [];
      const others = [
        ...daysIn(years, written),
        ...(textYears.every(isOld) ? near : near.slice(0, 1)),
      ];
      if (others.some((other) => fits(other, written))) return [];
    }
    if (day === undefined) {
      // 年の無い「2月29日」は、どの年かが始まりから決まるときだけ知らせる
      if (year === null && !settled && exists(LEAP_YEAR, month, date)) return [];
      return [`${year === null ? '' : `${year}年`}${month}月${date}日という日付はありません`];
    }
    return fits(day, written)
      ? []
      : [`${nameOf(day)}は${weekdayOf(day)}曜日です。日付か曜日が違っているかもしれません`];
  });
  return [...new Set(notes)];
}

/** 年の無い「2月29日」は、どの年か決められないので、うるう年でも平年でもその日より後の 3月1日 として見る */
const withoutLeapDay = (written: Written): Written =>
  written.year === null && written.month === 2 && written.date === 29
    ? { ...written, month: 3, date: 1, weekday: undefined }
    : written;

/** 開催概要の 1 行が、終わった催しのままかもしれないか。読み切れない書き方では、知らせない */
function isOver(label: string, value: string, today: Day, years: number[]): boolean {
  const item = textOf(label).replace(/\s/g, '');
  if (!EVENT_LABEL.test(item) || PAST_BY_NATURE.test(item)) return false;
  const text = textOf(value);
  const all = readWritten(text);
  const rest = restOf(text, all);
  const read = resolve(all.map(withoutLeapDay), today);
  const days = read.flat();
  if (
    days.length === 0 ||
    read.some((each) => each.length === 0) ||
    rest.replace(PLAIN, '') !== '' ||
    isVague(all, rest)
  )
    return false;
  const upcoming = all.some(
    (written) => written.year === null && daysIn(years, written).some((day) => day >= today),
  );
  if (upcoming) return false;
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
  const groups = pageTexts(config);
  const years = groups.flatMap(({ items }) =>
    items.flatMap(({ name, text }) => [name, text].flatMap(yearsIn)),
  );
  return groups.flatMap(({ heading, items }) =>
    items.flatMap(({ name, text }, index) => {
      const notes = dateNotes(text, now, years);
      if (name === COUNTDOWN_AT_NAME && isPassed(text, now)) notes.unshift(COUNTDOWN_NOTE);
      if (
        name.startsWith(OVERVIEW_NAME) &&
        isOver(name.slice(OVERVIEW_NAME.length), text, today, years)
      ) {
        notes.unshift(PAST_NOTE);
      }
      return notes.length === 0 ? [] : [{ heading, index, notes }];
    }),
  );
}
