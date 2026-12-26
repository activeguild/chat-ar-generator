import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import { SYSTEM_PROMPT } from '../chat/prompt';
import { TOOLS } from '../chat/tools';
import { parseImageTrackingConfig } from '../imageTracking/config';
import { renderImageTrackingPage } from '../imageTracking/page';
import { dateMarks } from '../publish/dateChecks';
import { pageTexts } from '../publish/pageTexts';
import { type LpBlock, parseAr360Config } from './config';
import { newBlock, setBlockItems, setBlockText } from './editing';
import { renderAr360Page } from './page';

type Plan = Extract<LpBlock, { type: 'schedule' }>['plans'][number];
const plan = (patch: object = {}) =>
  ({ time: '10:00', title: '開場', detail: '入口で受付', ...patch }) as Plan;
const schedule = (...plans: Plan[]): LpBlock => ({ type: 'schedule', plans });
const start: LpBlock = { type: 'button', text: '始める' };
const withBlocks = <T extends { lp: object }>(config: T, ...blocks: LpBlock[]): T => ({
  ...config,
  lp: { ...config.lp, blocks },
});

describe('予定表の設定（lp-schedule.md の R1）', () => {
  it.each([
    ['2 個', [plan(), plan()]],
    ['10 個', Array(10).fill(plan())],
    [
      'いちばん長い文',
      Array(2).fill(
        plan({ time: 'あ'.repeat(20), title: 'あ'.repeat(30), detail: 'あ'.repeat(100) }),
      ),
    ],
    ['空白だけの日時と名前', [plan({ time: ' ' }), plan({ title: ' ' })]],
    ['説明が空', [plan(), plan({ detail: '' })]],
  ])('%s は、360 度・画像トラッキングのどちらでも通す', (_, plans) => {
    const ar = withBlocks(editConfig, schedule(...plans), start);
    expect(parseAr360Config(ar)).toEqual({ ok: true, config: ar });
    const tracking = withBlocks(itConfig, schedule(...plans), start);
    expect(parseImageTrackingConfig(tracking)).toEqual({ ok: true, config: tracking });
  });

  it.each([
    [[plan()], 'plans: 2 個以上にしてください'],
    [Array(11).fill(plan()), 'plans: 10 個以下にしてください'],
    [[plan({ time: '' }), plan()], 'plans.0.time: 1 文字以上にしてください'],
    [[plan({ time: 'あ'.repeat(21) }), plan()], 'plans.0.time: 20 文字以下にしてください'],
    [[plan(), plan({ title: '' })], 'plans.1.title: 1 文字以上にしてください'],
    [[plan(), plan({ title: 'あ'.repeat(31) })], 'plans.1.title: 30 文字以下にしてください'],
    [[plan(), plan({ detail: 'あ'.repeat(101) })], 'plans.1.detail: 100 文字以下にしてください'],
    [[plan(), plan({ detail: undefined })], 'plans.1.detail: 必須です'],
  ])('範囲の外（%#）は、どちらでも断る', (plans, error) => {
    const refused = { ok: false, errors: [`lp.blocks.0.${error}`] };
    expect(parseAr360Config(withBlocks(editConfig, schedule(...plans), start))).toEqual(refused);
    expect(parseImageTrackingConfig(withBlocks(itConfig, schedule(...plans), start))).toEqual(
      refused,
    );
  });
});

describe('予定表のページ（lp-schedule.md の R1・R2）', () => {
  const lists = (...blocks: LpBlock[]) =>
    [
      renderAr360Page(withBlocks(editConfig, ...blocks)),
      renderImageTrackingPage(withBlocks(itConfig, ...blocks)),
    ].map(
      (html) =>
        new DOMParser()
          .parseFromString(html, 'text/html')
          .querySelector('.intro > #go + ol.lp-schedule') as HTMLElement,
    );

  it('書いた順に、日時・名前・説明を出し、一覧と伝える。説明が空・空白だけなら出さない', () => {
    const plans = [
      plan({ time: '14:00' }),
      plan({ title: '太鼓', detail: '' }),
      plan({ title: '閉会', detail: ' \n' }),
    ];
    for (const ol of lists(start, schedule(...plans))) {
      expect(ol.getAttribute('role')).toBe('list');
      expect(ol.innerHTML).toBe(
        '<li><span>14:00</span><strong>開場</strong><p>入口で受付</p></li>' +
          '<li><span>10:00</span><strong>太鼓</strong></li>' +
          '<li><span>10:00</span><strong>閉会</strong></li>',
      );
    }
  });

  it('説明の改行を残す', () => {
    for (const ol of lists(start, schedule(plan({ detail: '1 階\n受付' }), plan()))) {
      expect(ol.querySelector('p')?.textContent).toBe('1 階\n受付');
    }
  });

  it('タグは文字として出す', () => {
    const tag = '<b>1</b>';
    const tagged = plan({ time: tag, title: tag, detail: tag });
    for (const ol of lists(start, schedule(tagged, tagged))) {
      expect(ol.querySelector('b')).toBeNull();
      expect(ol.textContent).toBe(tag.repeat(6));
    }
  });
});

describe('予定表の編集と、文の確かめ（lp-schedule.md の R3・R5）', () => {
  it('足したときは、日時が「日時」、名前が「予定」、説明が空の 2 個で始まる', () => {
    const first = { time: '日時', title: '予定', detail: '' };
    expect(newBlock('schedule', [])).toEqual(schedule(first, first));
  });

  it('キャンバスからの書き換えの知らせでは変わらない', () => {
    const base = withBlocks(editConfig, schedule(plan(), plan()));
    expect(setBlockText(base, 0, 'x')).toBe(base);
    expect(setBlockItems(base, 0, ['x'])).toBe(base);
  });

  it('公開の前に確かめる文に出し、足したままの日時・名前なら仮の文と知らせる。空の説明は出さない', () => {
    const block = schedule(plan(), plan({ time: '日時', title: '予定', detail: '' }));
    const texts = pageTexts(withBlocks(editConfig, block, start))
      .flatMap((g) => g.items)
      .filter(({ name }) => name.startsWith('予定'));
    expect(texts.map(({ name, text, placeholder }) => [name, text, placeholder])).toEqual([
      ['予定 1 の日時', '10:00', false],
      ['予定 1', '開場', false],
      ['予定 1 の説明', '入口で受付', false],
      ['予定 2 の日時', '日時', true],
      ['予定 2', '予定', true],
    ]);
  });

  it('日付に合わない曜日・暦に無い日付は、どの欄でも知らせ、過ぎた日付は知らせない', () => {
    const notes = (first: object) =>
      dateMarks(
        withBlocks(editConfig, schedule(plan(first), plan({ time: '1975 年' })), start),
        Date.parse('2026-12-26T12:00:00+09:00'),
      ).map(({ heading, index, notes }) => [heading, index, notes]);
    const wrong = ['2026年12月20日は日曜日です。日付か曜日が違っているかもしれません'];
    expect(notes({ time: '2026年12月20日（日）' })).toEqual([]);
    expect(notes({ time: '2026年12月20日（月）' })).toEqual([['開始画面', 0, wrong]]);
    expect(notes({ title: '2026年12月20日（月）' })).toEqual([['開始画面', 1, wrong]]);
    expect(notes({ detail: '2026年12月20日（月）' })).toEqual([['開始画面', 2, wrong]]);
    expect(notes({ time: '2月30日' })).toEqual([
      ['開始画面', 0, ['2月30日という日付はありません']],
    ]);
  });
});

describe('予定表を Claude に伝える（lp-schedule.md の R4）', () => {
  it('出す場面・置く場所・書いてよいこと・できないことを伝える', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.startsWith('- LP の「予定表」'));
    for (const part of [
      '時刻や日付の付いた予定・出来事を 2 つ以上話したら',
      '開始ボタンの後に置く提案をする',
      '場所の希望があれば従う',
      '文や開催概要に書く代わりに',
      '早い順に並べる',
      'ユーザーが話したことだけを書き、作らない',
      '時刻の分からない予定があれば ask_user で聞く',
      '任されていて聞けないときは、その予定を載せずに、そのことを伝える',
      '1 つしか残らなければ、予定表を使わずに文か開催概要に書く',
      '長くて入らない日時・名前は、短くできる分だけを残し、残りを説明に書く',
      '催し全体に 1 つだけの期間・時間は開催概要に、手順は流れに書く',
      '11 個以上あれば、日ごとなどで 2 つの予定表に分けるか、載せる 10 個を ask_user で聞く',
      '任されていて聞けないときは、2 つに分け、それでも入らない（21 個以上ある・部品が 12 個を超える）なら、入る分だけを早い順に載せて、残りがあることを伝える',
      '時刻が来ても表示は変わらない',
      '予定ごとに写真やリンクを付ける・カレンダーに入れることもできない',
    ]) {
      expect(line).toContain(part);
    }
  });

  it('どちらの書き出しのツールでも選べる', () => {
    for (const tool of TOOLS.slice(1)) {
      const schema = JSON.stringify(tool);
      expect(schema).toContain('"schedule"');
      expect(schema).toContain(
        'schedule（plans 2〜10 個、各 { time 1〜20 文字・title 1〜30 文字・detail 0〜100 文字 }',
      );
    }
  });
});
