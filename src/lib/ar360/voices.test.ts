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

type Voice = Extract<LpBlock, { type: 'voices' }>['voices'][number];
const voice = (patch: object = {}) =>
  ({ text: '子どもが夢中でした', by: '30 代・来場者', ...patch }) as Voice;
const voices = (...list: Voice[]): LpBlock => ({ type: 'voices', voices: list });
const start: LpBlock = { type: 'button', text: '始める' };
const withBlocks = <T extends { lp: object }>(config: T, ...blocks: LpBlock[]): T => ({
  ...config,
  lp: { ...config.lp, blocks },
});

describe('お客様の声の設定（lp-voices.md の R1）', () => {
  it.each([
    ['1 個', [voice()]],
    ['4 個', Array(4).fill(voice())],
    ['いちばん長い文', [voice({ text: 'あ'.repeat(120), by: 'あ'.repeat(20) })]],
    ['話した人が空', [voice({ by: '' })]],
  ])('%s は、360 度・画像トラッキングのどちらでも通す', (_, list) => {
    const ar = withBlocks(editConfig, voices(...list), start);
    expect(parseAr360Config(ar)).toEqual({ ok: true, config: ar });
    const tracking = withBlocks(itConfig, voices(...list), start);
    expect(parseImageTrackingConfig(tracking)).toEqual({ ok: true, config: tracking });
  });

  it.each([
    [[], 'voices: 1 個以上にしてください'],
    [Array(5).fill(voice()), 'voices: 4 個以下にしてください'],
    [[voice({ text: '' })], 'voices.0.text: 1 文字以上にしてください'],
    [[voice({ text: 'あ'.repeat(121) })], 'voices.0.text: 120 文字以下にしてください'],
    [[voice({ by: 'あ'.repeat(21) })], 'voices.0.by: 20 文字以下にしてください'],
    [[voice({ by: undefined })], 'voices.0.by: 必須です'],
  ])('範囲の外（%#）は、どちらでも断る', (list, error) => {
    const refused = { ok: false, errors: [`lp.blocks.0.${error}`] };
    expect(parseAr360Config(withBlocks(editConfig, voices(...list), start))).toEqual(refused);
    expect(parseImageTrackingConfig(withBlocks(itConfig, voices(...list), start))).toEqual(refused);
  });
});

describe('お客様の声のページ（lp-voices.md の R1・R2）', () => {
  const lists = (...blocks: LpBlock[]) =>
    [
      renderAr360Page(withBlocks(editConfig, ...blocks)),
      renderImageTrackingPage(withBlocks(itConfig, ...blocks)),
    ].map(
      (html) =>
        new DOMParser()
          .parseFromString(html, 'text/html')
          .querySelector('.intro > #go + ul.lp-voices') as HTMLElement,
    );

  it('置いた順に、感想と話した人を引用の形で出し、一覧と伝える。話した人が無ければ感想だけを出す', () => {
    const list = [voice(), voice({ text: 'また来ます', by: '' }), voice({ by: ' ' })];
    for (const ul of lists(start, voices(...list))) {
      expect(ul.getAttribute('role')).toBe('list');
      expect(ul.innerHTML).toBe(
        '<li><blockquote>子どもが夢中でした</blockquote><span>30 代・来場者</span></li>' +
          '<li><blockquote>また来ます</blockquote></li>' +
          '<li><blockquote>子どもが夢中でした</blockquote></li>',
      );
    }
  });

  it('感想の改行を残す', () => {
    for (const ul of lists(start, voices(voice({ text: '1 行目\n2 行目' })))) {
      expect(ul.querySelector('blockquote')?.textContent).toBe('1 行目\n2 行目');
    }
  });

  it('タグは文字として出す', () => {
    const tag = '<b>1</b>';
    for (const ul of lists(start, voices(voice({ text: tag, by: tag })))) {
      expect(ul.querySelector('b')).toBeNull();
      expect(ul.textContent).toBe(tag.repeat(2));
    }
  });
});

describe('お客様の声の編集と、文の確かめ（lp-voices.md の R3・R5）', () => {
  it('足したときは、感想が「感想」、話した人が空の 1 つで始まる', () => {
    expect(newBlock('voices', [])).toEqual(voices({ text: '感想', by: '' }));
  });

  it('キャンバスからの書き換えの知らせでは変わらない', () => {
    const base = withBlocks(editConfig, voices(voice()));
    expect(setBlockText(base, 0, 'x')).toBe(base);
    expect(setBlockItems(base, 0, ['x'])).toBe(base);
  });

  it('公開の前に確かめる文に出し、「感想」のままなら仮の文と知らせる。空の話した人は出さない', () => {
    const block = voices(voice(), voice({ text: '感想', by: '' }), voice({ by: '〇〇さん' }));
    const texts = pageTexts(withBlocks(editConfig, block, start))
      .flatMap((g) => g.items)
      .filter(({ name }) => name.startsWith('お客様の声'));
    expect(texts.map(({ name, text, placeholder }) => [name, text, placeholder])).toEqual([
      ['お客様の声 1', '子どもが夢中でした', false],
      ['お客様の声 1 の話した人', '30 代・来場者', false],
      ['お客様の声 2', '感想', true],
      ['お客様の声 3', '子どもが夢中でした', false],
      ['お客様の声 3 の話した人', '〇〇さん', true],
    ]);
  });
});

describe('お客様の声を Claude に伝える（lp-voices.md の R4）', () => {
  it('出す場面・置く場所・書いてよいこと・できないことを伝える', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.startsWith('- LP の「お客様の声」'));
    for (const part of [
      '実際の感想・口コミ・アンケートの答えを話したら',
      '開始ボタンの後に置く提案をする',
      '場所の希望があれば従う',
      'ユーザーが話したとおりに書き、作らない・良く書き換えない',
      '120 文字に入らない感想と、20 文字に入らない話した人は、短くした文を見せて、使ってよいかを ask_user で確かめてから書く',
      '例を作って入れずに、本物の感想を ask_user で聞く',
      '氏名は、載せてよいと確かめられたときだけ書く',
      '5 つ以上あれば、載せる 4 つを ask_user で聞く',
      '任されていて聞けないときは、入らない声を載せずに、そのことを伝える',
      '話した人が分からなければ by を空の文字にする',
      'お金や品物を渡して書いてもらった感想なら、広告の決まりのため、そのことを注意書きに書くよう勧める',
      '星や点数を付ける',
    ]) {
      expect(line).toContain(part);
    }
  });

  it('どちらの書き出しのツールでも選べる', () => {
    for (const tool of TOOLS.slice(1)) {
      const schema = JSON.stringify(tool);
      expect(schema).toContain('"voices"');
      expect(schema).toContain('voices（voices 1〜4 個、各 { text 1〜120 文字・by 0〜20 文字 }');
    }
  });
});
