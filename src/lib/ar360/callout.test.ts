import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import { SYSTEM_PROMPT } from '../chat/prompt';
import { TOOLS } from '../chat/tools';
import { parseImageTrackingConfig } from '../imageTracking/config';
import { renderImageTrackingPage } from '../imageTracking/page';
import { type LpBlock, parseAr360Config } from './config';
import { newBlock, setBlockItems, setBlockText } from './editing';
import { renderAr360Page } from './page';

type Callout = Extract<LpBlock, { type: 'callout' }>;
const callout = (patch: object = {}) =>
  ({
    type: 'callout',
    title: '来場特典',
    text: '焼き菓子を\nプレゼント',
    look: 'line',
    ...patch,
  }) as Callout;
const start: LpBlock = { type: 'button', text: '始める' };
const withBlocks = <T extends { lp: object }>(config: T, ...blocks: LpBlock[]): T => ({
  ...config,
  lp: { ...config.lp, blocks },
});

describe('お知らせの枠の設定（lp-callout.md の R1・R2）', () => {
  it.each([
    ['見出し 20 文字・文 100 文字', { title: 'あ'.repeat(20), text: 'い'.repeat(100) }],
    ['空の文', { text: '' }],
    ['クーポン風の破線', { look: 'coupon' }],
    ['塗りつぶし', { look: 'filled' }],
  ])('%s は、360 度・画像トラッキングのどちらでも通す', (_, patch) => {
    const ar = withBlocks(editConfig, callout(patch), start);
    expect(parseAr360Config(ar)).toEqual({ ok: true, config: ar });
    const it = withBlocks(itConfig, callout(patch), start);
    expect(parseImageTrackingConfig(it)).toEqual({ ok: true, config: it });
  });

  it.each([
    [{ title: '' }, 'title: 1 文字以上にしてください'],
    [{ title: 'あ'.repeat(21) }, 'title: 20 文字以下にしてください'],
    [{ text: 'あ'.repeat(101) }, 'text: 100 文字以下にしてください'],
    [{ text: undefined }, 'text: 必須です'],
    [
      { look: 'neon' },
      "look: Invalid enum value. Expected 'line' | 'coupon' | 'filled', received 'neon'",
    ],
  ])('%j は、360 度・画像トラッキングのどちらでも断る', (patch, error) => {
    const refused = { ok: false, errors: [`lp.blocks.0.${error}`] };
    const blocks = [callout(patch), start];
    expect(parseAr360Config(withBlocks(editConfig, ...blocks))).toEqual(refused);
    expect(parseImageTrackingConfig(withBlocks(itConfig, ...blocks))).toEqual(refused);
  });
});

describe('お知らせの枠のページ（lp-callout.md の R1〜R3）', () => {
  const frames = (...blocks: LpBlock[]) =>
    [
      renderAr360Page(withBlocks(editConfig, ...blocks)),
      renderImageTrackingPage(withBlocks(itConfig, ...blocks)),
    ].map((html) => [
      ...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('.intro > *'),
    ]);

  it('置いた順で、見出しと文を枠に入れて出す', () => {
    const heading: LpBlock = { type: 'heading', text: '冬の市', size: 'medium' };
    for (const [first, frame, button, last] of frames(heading, callout(), start, callout())) {
      expect(first?.textContent).toBe('冬の市');
      expect(last?.outerHTML).toBe(frame?.outerHTML);
      expect(frame?.className).toBe('lp-callout lp-callout-line');
      expect([...(frame?.children ?? [])].map((el) => [el.tagName, el.textContent])).toEqual([
        ['STRONG', '来場特典'],
        ['P', '焼き菓子を\nプレゼント'],
      ]);
      expect(button?.id).toBe('go');
    }
  });

  it.each(['line', 'coupon', 'filled'] as const)('枠の見た目 %s をクラスで分ける', (look) => {
    for (const [frame] of frames(callout({ look }), start)) {
      expect(frame?.className).toBe(`lp-callout lp-callout-${look}`);
    }
  });

  it.each(['', ' \n　'])('文が空・空白だけ（%j）なら、段落を出さない', (text) => {
    for (const [frame] of frames(callout({ text }), start)) {
      expect(frame?.innerHTML).toBe('<strong>来場特典</strong>');
    }
  });

  it('タグは文字として出す', () => {
    const tag = '<b>特典</b>';
    for (const [frame] of frames(callout({ title: tag, text: tag }), start)) {
      expect([...(frame?.children ?? [])].map((el) => el.textContent)).toEqual([tag, tag]);
      expect(frame?.querySelector('b')).toBeNull();
    }
  });
});

describe('お知らせの枠の編集（lp-callout.md の R5）', () => {
  it('足したときは、枠線の「お知らせ」で始まる', () => {
    expect(newBlock('callout', [])).toEqual({
      type: 'callout',
      title: 'お知らせ',
      text: '文',
      look: 'line',
    });
  });

  it('キャンバスからの書き換えの知らせでは変わらない', () => {
    const base = withBlocks(editConfig, callout());
    expect(setBlockText(base, 0, 'x')).toBe(base);
    expect(setBlockItems(base, 0, ['x'])).toBe(base);
  });
});

describe('お知らせの枠を Claude に伝える（lp-callout.md の R7）', () => {
  it('出す場面・置く場所・書いてよいこと・できないことを伝える', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.startsWith('- LP の「お知らせの枠」'));
    for (const part of [
      '特典・プレゼント・割引・期間の限定など、いちばん見てほしい一言を話したら',
      '開始ボタンの前に置く提案をする',
      '内容・条件・期限は、ユーザーが話したことだけを書き、作らない',
      '1 つの LP に 1 つまで',
      'ほかの部品に重ねて書かない',
      '塗りつぶし（filled）は開始ボタンと紛れるので、開始ボタンのすぐ上・すぐ下に置かない',
      '押す・コピーする・使用済みの印を付ける・リンクにすることはできない',
      'クリアした人だけに見せるコード',
    ]) {
      expect(line).toContain(part);
    }
  });

  it('どちらの書き出しのツールでも選べる', () => {
    for (const tool of TOOLS.slice(1)) {
      const schema = JSON.stringify(tool);
      expect(schema).toContain('"callout"');
      expect(schema).toContain(
        'callout（title 1〜20 文字・text 0〜100 文字・look line / coupon / filled',
      );
      expect(schema).toContain('"look":{"type":"string","enum":["line","coupon","filled"]}');
    }
  });
});
