import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import { SYSTEM_PROMPT } from '../chat/prompt';
import { TOOLS } from '../chat/tools';
import { parseImageTrackingConfig } from '../imageTracking/config';
import { renderImageTrackingPage } from '../imageTracking/page';
import { pageTexts } from '../publish/pageTexts';
import { type LpBlock, parseAr360Config } from './config';
import { newBlock, setBlockItems, setBlockText } from './editing';
import { renderAr360Page } from './page';

type Figure = Extract<LpBlock, { type: 'stats' }>['figures'][number];
const figure = (patch: object = {}) => ({ value: '120 万人', label: '利用者', ...patch }) as Figure;
const stats = (...figures: Figure[]): LpBlock => ({ type: 'stats', figures });
const start: LpBlock = { type: 'button', text: '始める' };
const withBlocks = <T extends { lp: object }>(config: T, ...blocks: LpBlock[]): T => ({
  ...config,
  lp: { ...config.lp, blocks },
});

describe('数字の設定（lp-stats.md の R1）', () => {
  it.each([
    ['1 個', [figure()]],
    ['4 個', Array(4).fill(figure())],
    ['いちばん長い文', [figure({ value: '1'.repeat(10), label: 'あ'.repeat(16) })]],
  ])('%s は、360 度・画像トラッキングのどちらでも通す', (_, figures) => {
    const ar = withBlocks(editConfig, stats(...figures), start);
    expect(parseAr360Config(ar)).toEqual({ ok: true, config: ar });
    const it = withBlocks(itConfig, stats(...figures), start);
    expect(parseImageTrackingConfig(it)).toEqual({ ok: true, config: it });
  });

  it.each([
    [[], 'figures: 1 個以上にしてください'],
    [Array(5).fill(figure()), 'figures: 4 個以下にしてください'],
    [[figure({ value: '' })], 'figures.0.value: 1 文字以上にしてください'],
    [[figure({ value: '1'.repeat(11) })], 'figures.0.value: 10 文字以下にしてください'],
    [[figure({ label: '' })], 'figures.0.label: 1 文字以上にしてください'],
    [[figure({ label: 'あ'.repeat(17) })], 'figures.0.label: 16 文字以下にしてください'],
    [[figure({ label: undefined })], 'figures.0.label: 必須です'],
  ])('範囲の外（%#）は、どちらでも断る', (figures, error) => {
    const refused = { ok: false, errors: [`lp.blocks.0.${error}`] };
    expect(parseAr360Config(withBlocks(editConfig, stats(...figures), start))).toEqual(refused);
    expect(parseImageTrackingConfig(withBlocks(itConfig, stats(...figures), start))).toEqual(
      refused,
    );
  });
});

describe('数字のページ（lp-stats.md の R1・R2）', () => {
  const lists = (...blocks: LpBlock[]) =>
    [
      renderAr360Page(withBlocks(editConfig, ...blocks)),
      renderImageTrackingPage(withBlocks(itConfig, ...blocks)),
    ].map(
      (html) =>
        new DOMParser()
          .parseFromString(html, 'text/html')
          .querySelector('.intro > #go + ul.lp-stats') as HTMLElement,
    );

  it('置いた順に、数字と何の数字かを出し、一覧と伝える', () => {
    for (const list of lists(start, stats(figure(), figure({ value: '50 年', label: '創業' })))) {
      expect(list.getAttribute('role')).toBe('list');
      expect(list.innerHTML).toBe(
        '<li><strong>120 万人</strong><span>利用者</span></li><li><strong>50 年</strong><span>創業</span></li>',
      );
    }
  });

  it.each([
    // 半角を 1、全角を 2 と数えて 8 まで
    ['12345678', false],
    ['123456789', true],
    ['120万人', false],
    ['1200 万人', true],
    ['約百万人', false],
    ['約二百万人', true],
    // 日本語の書体で全角の幅になる記号
    ['★★★★', false],
    ['★★★★★', true],
  ])('幅のある数字（%s）が 1 つでもあれば、並べた数字を全部少し小さくする: %s', (value, long) => {
    for (const list of lists(start, stats(figure({ value: '50 年' }), figure({ value })))) {
      expect(list.className).toBe(long ? 'lp-stats lp-stats-long' : 'lp-stats');
    }
  });

  it('1 つだけなら幅いっぱいに出るので、長くても小さくしない', () => {
    for (const list of lists(start, stats(figure({ value: '12,345,678' })))) {
      expect(list.className).toBe('lp-stats');
    }
  });

  it('タグは文字として出す', () => {
    const tag = '<b>1</b>';
    for (const list of lists(start, stats(figure({ value: tag, label: tag })))) {
      expect(list.querySelector('b')).toBeNull();
      expect(list.textContent).toBe(tag.repeat(2));
    }
  });
});

describe('数字の編集と、文の確かめ（lp-stats.md の R3・R5）', () => {
  it('足したときは、「0」と「項目」の組 2 つで始まる', () => {
    const blank = { value: '0', label: '項目' };
    expect(newBlock('stats', [])).toEqual(stats(blank, blank));
  });

  it('キャンバスからの書き換えの知らせでは変わらない', () => {
    const base = withBlocks(editConfig, stats(figure()));
    expect(setBlockText(base, 0, 'x')).toBe(base);
    expect(setBlockItems(base, 0, ['x'])).toBe(base);
  });

  it('公開の前に確かめる文に出し、「0」か「項目」のままなら仮の文と知らせる', () => {
    const block = stats(
      figure(),
      figure({ value: '0' }),
      figure({ label: '項目' }),
      figure({ value: '0 円', label: '参加費' }),
    );
    const texts = pageTexts(withBlocks(editConfig, block, start))
      .flatMap((g) => g.items)
      .filter(({ name }) => name.startsWith('数字: '));
    expect(texts.map(({ name, text, placeholder }) => [name, text, placeholder])).toEqual([
      ['数字: 利用者', '120 万人', false],
      ['数字: 利用者', '0', true],
      ['数字: 項目', '120 万人', true],
      ['数字: 参加費', '0 円', false],
    ]);
  });
});

describe('数字を Claude に伝える（lp-stats.md の R4）', () => {
  it('出す場面・置く場所・書いてよいこと・できないことを伝える', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.startsWith('- LP の「数字」'));
    for (const part of [
      '実績の数字を話したら',
      '開始ボタンの後に置く提案をする',
      '場所の希望があれば従う',
      'ユーザーが話したとおりに書き、作らない・丸めない・計算しない',
      '「No.1」「満足度」のように根拠の要る数字は、調べた時期や調べ方をユーザーが話していれば注意書きに書き、話していなければ、添えるかを ask_user で聞く',
      '年だけなら「1975 年」「創業」と書いてよい',
      '値段・日時・電話番号は書かない',
      '数え上がる動き',
    ]) {
      expect(line).toContain(part);
    }
  });

  it('どちらの書き出しのツールでも選べる', () => {
    for (const tool of TOOLS.slice(1)) {
      const schema = JSON.stringify(tool);
      expect(schema).toContain('"stats"');
      expect(schema).toContain('stats（figures 1〜4 個、各 { value 1〜10 文字・label 1〜16 文字 }');
    }
  });
});
