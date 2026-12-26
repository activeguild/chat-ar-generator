import { describe, expect, it } from 'vitest';
import type { ArConfig } from '../ar/config';
import type { LpBlock } from '../ar360/config';
import { exampleConfig } from '../ar360/examples';
import { dateMarks, dateNotes } from './dateChecks';
import { pageTexts } from './pageTexts';

/** 2026-12-26（土）12:00 の日本時間 */
const NOW = Date.parse('2026-12-26T12:00:00+09:00');
const PAST = '過ぎた日付です。終わった催しのままになっていないか確かめてください';
const COUNTDOWN_PAST =
  'この日時は過ぎています。ページには残りの日数が出ず、過ぎた後の文だけが出ます';
const wrong = (date: string, weekday: string) =>
  `${date}は${weekday}曜日です。日付か曜日が違っているかもしれません`;
const missing = (date: string) => `${date}という日付はありません`;

const base = exampleConfig('starHunt');
const withBlocks = (...blocks: LpBlock[]): ArConfig => ({
  ...base,
  title: '催し',
  description: '',
  lp: { ...base.lp, blocks },
});
const notesOf = (config: ArConfig, now = NOW) => dateMarks(config, now).map((mark) => mark.notes);
const overview = (label: string, value: string) =>
  notesOf(withBlocks({ type: 'overview', rows: [{ label, value }] })).flat();

describe('日付と曜日の食い違い（R3）', () => {
  it.each([
    ['12月31日（水）まで', [wrong('2026年12月31日', '木')]],
    ['12月31日（木）まで', []],
    // 全角・ほかの書き方
    ['１２月３１日（水）', [wrong('2026年12月31日', '木')]],
    ['令和8年12月31日(水・祝)', [wrong('2026年12月31日', '木')]],
    ['令和元年5月1日（木）', [wrong('2019年5月1日', '水')]],
    ['2026/12/31（水曜日）', [wrong('2026年12月31日', '木')]],
    ['2026-12-31 (水)', [wrong('2026年12月31日', '木')]],
    ['2026.12.31水曜', [wrong('2026年12月31日', '木')]],
    ['12/31（水）', [wrong('2026年12月31日', '木')]],
    ['12/31（木）', []],
    // 昔の日付も、年があれば見る
    ['1965年4月1日（金）に創業', [wrong('1965年4月1日', '木')]],
    // 続けて書いた日
    ['2027年5月3日（月）〜5日（木）', [wrong('2027年5月5日', '水')]],
    ['2027年5月3日（月）・4日（火）、5日（水）', []],
    ['2027年5月3日（日）から5日（水）', [wrong('2027年5月3日', '月')]],
    ['5月30日〜2日（水）', []],
    // 年をまたぐ
    ['2026年12月30日（水）〜1月3日（日）', []],
    ['2026年12月30日（水）〜1月3日（土）', [wrong('2027年1月3日', '日')]],
    ['12月30日（水）〜1月3日（日）', []],
    ['1月5日（火）、12月28日（月）', []],
    ['1月5日（火）・6日（水）、12月28日（月）', []],
    // 同じ間違いが 2 か所にあっても 1 回だけ
    ['12月31日（水）と12月31日（水）', [wrong('2026年12月31日', '木')]],
  ])('%s', (text, expected) => {
    expect(dateNotes(text, NOW)).toEqual(expected);
  });

  it.each([
    ['120 日前は、終わったばかりとも読む', '8月28日（金）', []],
    ['121 日前は、次の年の日とみなす', '8月27日（木）', [wrong('2027年8月27日', '金')]],
    ['84 日前の催しの報告', '10月3日（土）に開催しました', []],
    ['次の年の夏', '8月8日（日）', []],
    ['今日', '12月26日（土）', []],
    ['今日の曜日違い', '12月26日（金）', [wrong('2026年12月26日', '土')]],
  ])('年の無い日付: %s', (_, text, expected) => {
    expect(dateNotes(text, NOW)).toEqual(expected);
  });

  it.each([
    '1/2 サイズ',
    '12/31 まで',
    '3月10日間限定（水）',
    '5月3日〜5日目（水）',
    '5月3日から5日前（水）',
    '土日祝',
    '12月31日 10:00（水）',
    '12月31日（日本時間）',
    '12月31日（土日のみ）',
    '電話 2026-12-3111',
    'https://example.test/2026/12/31（水）',
    '毎週水曜',
    '',
  ])('日付・曜日とみなさない: %s', (text) => {
    expect(dateNotes(text, NOW)).toEqual([]);
  });

  it('日本時間の日付で決める（UTC ではまだ前の日）', () => {
    // 日本時間の 2027-01-01 00:30
    const newYear = Date.parse('2027-01-01T00:30:00+09:00');
    expect(dateNotes('1月1日（金）', newYear)).toEqual([]);
    expect(dateNotes('1月1日（土）', newYear)).toEqual([wrong('2027年1月1日', '金')]);
  });
});

describe('暦に無い日付（R4）', () => {
  it.each([
    ['2月30日まで', [missing('2月30日')]],
    ['13月1日', [missing('13月1日')]],
    ['4月31日（金）', [missing('4月31日')]],
    ['2027年2月29日', [missing('2027年2月29日')]],
    ['2027/2/29', [missing('2027年2月29日')]],
    ['2027年2月27日〜30日', [missing('2月30日')]],
    ['2027年2月27日〜29日', [missing('2月29日')]],
    ['2027年2月27日〜2月29日', [missing('2月29日')]],
    ['2027年12月30日〜2月29日（火）', []],
    ['1月0日', [missing('1月0日')]],
    ['0月5日', [missing('0月5日')]],
    ['2028年2月29日（火）', []],
    // 年が無ければ、次のうるう年の日とみなす
    ['2月29日（火）', []],
    ['2月29日（月）', [wrong('2028年2月29日', '火')]],
  ])('%s', (text, expected) => {
    expect(dateNotes(text, NOW)).toEqual(expected);
  });
});

describe('カウントダウン（R1）', () => {
  const at = (value: string) =>
    notesOf(withBlocks({ type: 'countdown', label: '開催まで', at: value, done: '開催中' }));

  it.each([
    ['2026-12-25T18:00', [[COUNTDOWN_PAST]]],
    ['2026-12-26T12:00', [[COUNTDOWN_PAST]]],
    ['2026-12-26T12:01', []],
  ])('%s', (value, expected) => {
    expect(at(value)).toEqual(expected);
  });
});

describe('開催概要の過ぎた日付（R2）', () => {
  it.each([
    ['期間', '2026年12月1日〜12月25日'],
    ['期間', '12月1日（火）〜12月25日（金）'],
    ['期間', '12月1日〜12月25日'],
    ['日時', '2026年12月25日 10:00〜17:00'],
    ['日時', '2026年12月25日（金）10時から17時'],
    ['日時', '2025年12月24日'],
    ['日時', '2024年12月26日'],
    ['受付期間', '12月1日〜12月20日'],
    // いちばん後の日で決める（書いた順ではなく）
    ['日時', '2026年12月25日、2026年12月1日〜'],
  ])('印が付く: %s「%s」', (label, value) => {
    expect(overview(label, value)).toEqual([PAST]);
  });

  it.each([
    ['期間', '2026年12月1日〜12月26日'],
    ['期間', '2026年12月1日〜'],
    ['期間', '2026年12月1日（火）10:00〜'],
    ['期間', '12月1日から、なくなり次第終了'],
    ['期間', '2026年12月1日以降'],
    ['期間', '10月1日〜3月31日'],
    ['日時', '8月1日'],
    ['発売日', '2026年10月1日'],
    ['設立', '2026年4月1日'],
    ['完成', '2024年12月25日'],
    ['完成', '2019年3月20日'],
    ['会場', '1 階ロビー'],
  ])('印が付かない: %s「%s」', (label, value) => {
    expect(overview(label, value)).toEqual([]);
  });

  it('曜日の食い違いと重なれば、両方を付ける', () => {
    expect(overview('日時', '2026年12月25日（木）')).toEqual([PAST, wrong('2026年12月25日', '金')]);
  });

  it('開催概要とカウントダウンのほかの文では、過ぎた日付を知らせない', () => {
    expect(notesOf(withBlocks({ type: 'text', text: '2026年12月1日に始めました' }))).toEqual([]);
  });
});

describe('印を付ける場所', () => {
  it('まとまりの見出しと、その中の番号で返す', () => {
    const config = {
      ...withBlocks(
        { type: 'heading', text: '冬まつり', size: 'large' },
        { type: 'text', text: '12月31日（水）まで' },
      ),
      description: '2月30日まで',
    };
    const marks = dateMarks(config, NOW);
    expect(marks).toEqual([
      { heading: 'ページ', index: 1, notes: [missing('2月30日')] },
      { heading: '開始画面', index: 1, notes: [wrong('2026年12月31日', '木')] },
    ]);
    const sections = pageTexts(config);
    expect(
      marks.map((m) => sections.find((s) => s.heading === m.heading)?.items[m.index]?.text),
    ).toEqual(['2月30日まで', '12月31日（水）まで']);
  });

  it('日付の無い AR には、印を付けない', () => {
    expect(dateMarks(base, NOW)).toEqual([]);
  });
});
