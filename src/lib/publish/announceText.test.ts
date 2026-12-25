import { describe, expect, it } from 'vitest';
import type { ArConfig } from '../ar/config';
import type { LpBlock } from '../ar360/config';
import { exampleConfig } from '../ar360/examples';
import { parseImageTrackingConfig } from '../imageTracking/config';
import { newPart } from '../imageTracking/editing';
import { announceTexts, X_LIMIT, xLength } from './announceText';

const URL = 'https://example.com/ar/';
const button: LpBlock = { type: 'button', text: 'はじめる' };
const overview = (...rows: [string, string][]): LpBlock => ({
  type: 'overview',
  rows: rows.map(([label, value]) => ({ label, value })),
});

function page(description: string, ...blocks: LpBlock[]): ArConfig {
  const base = exampleConfig('starHunt');
  return {
    ...base,
    title: '空飛ぶ水族館',
    description,
    lp: { ...base.lp, blocks: [...blocks, button] },
  };
}

describe('xLength', () => {
  it.each([
    ['', 0],
    ['abc 123', 7],
    ['あ', 2],
    ['水族館、開催！', 14],
    ['“’–', 3],
    ['a\nb', 3],
    ['🎉', 2],
    // 家族・国旗・数字の絵文字は、組み合わせていても 1 つ
    ['👨‍👩‍👧‍👦', 2],
    ['🇯🇵', 2],
    ['1️⃣', 2],
    ['か\u3099', 2],
    ['\u20AC\u2020', 4],
    [URL, 23],
    [`https://example.com/${'a'.repeat(200)}`, 23],
    ['http://a.jp', 23],
    [`見て${URL}\nhttps://b.jp/ へ`, 4 + 23 + 1 + 23 + 1 + 2],
  ])('%j は %i', (text, length) => {
    expect(xLength(text)).toBe(length);
  });
});

describe('announceTexts', () => {
  const rows: [string, string][] = [
    ['期間', '1月10日〜2月28日'],
    ['場所', '駅前広場'],
  ];

  it('タイトル・説明・開催概要・体験のしかた・URL を並べる', () => {
    expect(announceTexts(page('まわりを魚が泳ぐ AR です', overview(...rows)), URL)).toEqual({
      short: [
        '空飛ぶ水族館',
        'まわりを魚が泳ぐ AR です',
        '',
        '期間: 1月10日〜2月28日',
        '場所: 駅前広場',
        '',
        'アプリ不要・スマホのブラウザで体験できます',
        URL,
      ].join('\n'),
      shortened: false,
      long: [
        '空飛ぶ水族館',
        '',
        'まわりを魚が泳ぐ AR です',
        '',
        '■ 開催概要',
        '期間: 1月10日〜2月28日',
        '場所: 駅前広場',
        '',
        '■ 体験のしかた',
        'スマホで下の URL を開き、開始ボタンを押すと始まります。アプリは要りません',
        URL,
      ].join('\n'),
    });
  });

  it('説明も部品も無ければ、見出しも空行も増やさない', () => {
    expect(announceTexts(page(' \n '), URL)).toEqual({
      short: `空飛ぶ水族館\n\nアプリ不要・スマホのブラウザで体験できます\n${URL}`,
      shortened: false,
      long: `空飛ぶ水族館\n\n■ 体験のしかた\nスマホで下の URL を開き、開始ボタンを押すと始まります。アプリは要りません\n${URL}`,
    });
  });

  it('お知らせの枠は、くわしい文にだけ、見出しにして入れる。文が空なら見出しだけ', () => {
    const { short, long, shortened } = announceTexts(
      page(
        '',
        { type: 'callout', title: '来場特典', text: '先着 100 名にステッカー', look: 'line' },
        { type: 'callout', title: '入場無料', text: ' \n ', look: 'filled' },
      ),
      URL,
    );
    expect(long).toContain(
      '空飛ぶ水族館\n\n■ 来場特典\n先着 100 名にステッカー\n\n■ 入場無料\n\n■ 体験のしかた\n',
    );
    expect(short).not.toContain('来場特典');
    expect(shortened).toBe(false);
  });

  it('開催概要の内容の 2 行目からは字下げし、2 つある表は続けて並べる', () => {
    const { long } = announceTexts(
      page('', overview(['時間', '10:00〜\n18:00']), overview(['料金', '無料'])),
      URL,
    );
    expect(long).toContain('■ 開催概要\n時間: 10:00〜\n　18:00\n料金: 無料\n\n');
  });

  it('画像トラッキングでは、対象の絵にかざすことを書く', () => {
    const result = parseImageTrackingConfig({
      arType: 'imageTracking',
      preset: 'popOut',
      title: '動くポスター',
      description: '',
      target: { file: 'image-1.jpg' },
      parts: [{ ...newPart('text', [], []), text: '新発売' }],
      features: { fireworks: false, ambient: { type: 'none' } },
      lp: exampleConfig('starHunt').lp,
      ui: { sound: 'none' },
    });
    if (!result.ok) throw new Error(result.errors.join('\n'));
    const { short, long } = announceTexts(result.config, URL);
    expect(short).toContain('アプリ不要・スマホのブラウザで開き、対象の絵にかざすと体験できます\n');
    expect(long).toContain(
      'スマホで下の URL を開き、開始ボタンを押して、対象の絵（ポスターなど）にかざすと始まります。アプリは要りません\n',
    );
  });

  it('入り切らない説明は丸ごと省き、開催概要は残す。くわしい文には全部入れる', () => {
    const description = '魚'.repeat(200);
    const { short, shortened, long } = announceTexts(page(description, overview(...rows)), URL);
    expect(short).not.toContain('魚');
    expect(short).toContain('場所: 駅前広場');
    expect(shortened).toBe(true);
    expect(xLength(short)).toBeLessThanOrEqual(X_LIMIT);
    expect(long).toContain(description);
  });

  it('説明は、足してちょうど 280 なら入れ、281 なら省く', () => {
    const room = X_LIMIT - xLength(announceTexts(page(''), URL).short) - 1;
    const fits = announceTexts(page('x'.repeat(room)), URL);
    expect(xLength(fits.short)).toBe(X_LIMIT);
    expect(fits.shortened).toBe(false);
    const over = announceTexts(page('x'.repeat(room + 1)), URL);
    expect(over.short).toBe(announceTexts(page(''), URL).short);
    expect(over.shortened).toBe(true);
  });

  it('説明と開催概要の両方は入らないとき、説明を残す', () => {
    const { short, shortened } = announceTexts(page('魚'.repeat(95), overview(...rows)), URL);
    expect(short).toContain('魚'.repeat(95));
    expect(short).not.toContain('期間');
    expect(shortened).toBe(true);
  });

  it('開催概要は、ちょうど 280 になる行までを入れ、入らない行が出たらその後も入れない', () => {
    const base = xLength(announceTexts(page('', overview(['a', 'b'])), URL).short);
    // 1 行目「a: b」に続けて、改行・「c: 」と合わせてちょうど 280 にする
    const room = X_LIMIT - base - xLength('\nc: ');
    const fits = announceTexts(page('', overview(['a', 'b'], ['c', 'x'.repeat(room)])), URL);
    expect(xLength(fits.short)).toBe(X_LIMIT);
    expect(fits.shortened).toBe(false);
    const over = announceTexts(
      page('', overview(['a', 'b'], ['c', 'x'.repeat(room + 1)], ['d', 'e'])),
      URL,
    );
    expect(over.short).toContain('a: b\n\n');
    expect(over.short).not.toContain('c: ');
    expect(over.short).not.toContain('d: e');
    expect(over.shortened).toBe(true);
  });
});
