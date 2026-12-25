import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import { parseImageTrackingConfig } from '../imageTracking/config';
import { renderImageTrackingPage } from '../imageTracking/page';
import { LP_HEADING_MARKS, type Lp, parseAr360Config } from './config';
import { sameConfig } from './editing';
import { renderAr360Page } from './page';
import { headingMarkColor } from './readability';

const withLp = <T extends { lp: Lp }>(config: T, patch: Partial<Lp>): T => ({
  ...config,
  lp: { ...config.lp, ...patch },
});
const starts = (patch: Partial<Lp>) =>
  [
    renderAr360Page(withLp(editConfig, patch)),
    renderImageTrackingPage(withLp(itConfig, patch)),
  ].map((html) => {
    const start = new DOMParser().parseFromString(html, 'text/html').getElementById('start');
    if (start === null) throw new Error('LP が無い');
    return start;
  });
const solid = (color: string) => ({ type: 'solid', color }) as const;
/** 白い背景に濃い文字、橙のボタン */
const colors = (patch: Partial<Lp>): Lp => ({
  ...editConfig.lp,
  background: solid('#FFFFFF'),
  textColor: '#222222',
  buttonColor: '#F2A541',
  headingMark: 'underline',
  ...patch,
});

describe('見出しの飾りの設定（lp-heading-mark.md の R1・R6）', () => {
  it('none・marker・underline・rays と省略だけを受け付ける', () => {
    expect(LP_HEADING_MARKS).toEqual(['none', 'marker', 'underline', 'rays']);
    for (const patch of [{}, ...LP_HEADING_MARKS.map((headingMark) => ({ headingMark }))]) {
      const config = withLp(editConfig, patch);
      expect(parseAr360Config(config)).toEqual({ ok: true, config });
      const tracking = withLp(itConfig, patch);
      expect(parseImageTrackingConfig(tracking)).toEqual({ ok: true, config: tracking });
    }
    const headingMark = 'ribbon' as Lp['headingMark'];
    for (const result of [
      parseAr360Config(withLp(editConfig, { headingMark })),
      parseImageTrackingConfig(withLp(itConfig, { headingMark })),
    ]) {
      expect(result).toEqual({ ok: false, errors: [expect.stringMatching(/^lp\.headingMark: /)] });
    }
  });

  it('「設定に無い」と none は、変えていない扱いにする', () => {
    expect(sameConfig(editConfig, withLp(editConfig, { headingMark: 'none' }))).toBe(true);
    expect(sameConfig(itConfig, withLp(itConfig, { headingMark: 'none' }))).toBe(true);
    expect(sameConfig(editConfig, withLp(editConfig, { headingMark: 'rays' }))).toBe(false);
  });
});

describe('見出しの飾りのページ（R1・R2）', () => {
  it('選んだ飾りの名前と色を LP に付け、省略と none では何も付けない', () => {
    const { background, textColor, buttonColor } = colors({});
    for (const headingMark of ['marker', 'underline', 'rays'] as const) {
      for (const start of starts({ background, textColor, buttonColor, headingMark })) {
        expect([...start.classList]).toContain(`lp-hm-${headingMark}`);
        expect(start.style.getPropertyValue('--lp-mark')).toBe(
          headingMark === 'marker' ? '#F2A54180' : '#F2A541',
        );
      }
    }
    for (const start of [...starts({}), ...starts({ headingMark: 'none' })]) {
      expect(start.className).not.toContain('lp-hm-');
      expect(start.style.getPropertyValue('--lp-mark')).toBe('');
    }
  });

  it('飾りの見た目が CSS にある', () => {
    const css = readFileSync('runtime/ar360.css', 'utf8');
    for (const mark of LP_HEADING_MARKS.filter((m) => m !== 'none')) {
      expect(css).toContain(`.lp-hm-${mark} .intro [class^="lp-h-"]`);
    }
    // 広い画面では、両わきの線を部品の並ぶ幅の外に出す（R5）
    expect(css).toMatch(
      /@media \(min-width: 40rem\) \{\s+\.lp-hm-rays \.intro \[class\^="lp-h-"\] \{\s+max-width: calc\(100% \+ 1\.7em\);/,
    );
    // 切れ目の無い長い語でも、横にはみ出さない（R5）
    expect(css).toMatch(
      /\[class\*="lp-hm-"\] \.intro \[class\^="lp-h-"\] \{\s+box-sizing: border-box;\s+max-width: 100%;\s+overflow-wrap: anywhere;/,
    );
  });
});

describe('見出しの飾りの色（R3・R4）', () => {
  it.each([
    ['ボタンの色が背景と違う', {}, '#F2A541'],
    // 白との青の差は #FFFFCD が 0.196、#FFFFCE が 0.192
    ['ちょうど見分けられる', { buttonColor: '#FFFFCD' }, '#FFFFCD'],
    ['わずかに足りない', { buttonColor: '#FFFFCE' }, '#222222'],
    ['ボタンの色が背景と同じ', { buttonColor: '#FFFFFF' }, '#222222'],
    [
      'グラデーションの片方に溶ける',
      { background: { type: 'gradient', from: '#14213D', to: '#F2A541' }, textColor: '#FFFFFF' },
      '#FFFFFF',
    ],
    [
      'グラデーションの上の色に溶ける',
      { background: { type: 'gradient', from: '#F2A541', to: '#14213D' }, textColor: '#FFFFFF' },
      '#FFFFFF',
    ],
    // 白とは 0.196 離れているが、模様の所の色とは 0.176 しか離れていない
    ['模様の所に溶ける', { buttonColor: '#FFFFCD', pattern: 'dots' }, '#222222'],
    ['画像の背景では、ボタンの色を使う', { background: { type: 'blurredPanorama' } }, '#F2A541'],
  ] as [string, Partial<Lp>, string][])('線: %s', (_, patch, expected) => {
    expect(headingMarkColor(colors(patch))).toBe(expected);
  });

  it.each([
    ['読める', {}, '#F2A54180'],
    // 白地の #595959 に黒を重ねる。比は 50% で 1.8、40% で 2.6、30% で 3.5、20% で 4.4
    ['どれでも足りない', { textColor: '#595959', buttonColor: '#000000' }, '#00000033'],
    // 白地の #222222 に黒を重ねる。比は 50% で 4.0、40% で 5.6
    ['少しうすくすれば読める', { textColor: '#222222', buttonColor: '#000000' }, '#00000066'],
    // 白地の #333333 に黒を重ねる。比は 50% で 3.4、40% で 4.4、30% で 5.8
    ['うすくすれば読める', { textColor: '#333333', buttonColor: '#000000' }, '#0000004d'],
    [
      '画像の背景: ボタンの色の上で読める',
      { background: { type: 'blurredPanorama' }, textColor: '#FFFFFF', buttonColor: '#1E3A8A' },
      '#1E3A8A80',
    ],
    [
      '画像の背景: ボタンの色の上では読めない',
      { background: { type: 'blurredPanorama' }, textColor: '#FFFFFF' },
      '#F2A54133',
    ],
  ] as [string, Partial<Lp>, string][])('蛍光ペン: %s', (_, patch, expected) => {
    expect(headingMarkColor(colors({ headingMark: 'marker', ...patch }))).toBe(expected);
  });

  it('色を打っている途中は、飾りを付けない', () => {
    for (const patch of [
      { buttonColor: '#FF' },
      { textColor: '#FF' },
      { background: solid('#FF') },
    ]) {
      expect(headingMarkColor(colors(patch))).toBeNull();
    }
    for (const start of starts({ headingMark: 'rays', buttonColor: '#FF' })) {
      expect(start.className).not.toContain('lp-hm-');
    }
  });
});
