import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import { parseImageTrackingConfig } from '../imageTracking/config';
import { renderImageTrackingPage } from '../imageTracking/page';
import { LP_BUTTON_MOTIONS, type Lp, parseAr360Config } from './config';
import { sameConfig } from './editing';
import { type PageEditor, renderAr360Page } from './page';

const withLp = <T extends { lp: Lp }>(config: T, patch: Partial<Lp>): T => ({
  ...config,
  lp: { ...config.lp, ...patch },
});
const starts = (patch: Partial<Lp>, editor?: PageEditor) =>
  [
    renderAr360Page(withLp(editConfig, patch), editor),
    renderImageTrackingPage(withLp(itConfig, patch), editor),
  ].map((html) => {
    const start = new DOMParser().parseFromString(html, 'text/html').getElementById('start');
    if (start === null) throw new Error('LP が無い');
    return start;
  });

describe('開始ボタンの動きの設定（lp-button-motion.md の R1・R6）', () => {
  it('none・ripple・shine と省略だけを受け付ける', () => {
    expect(LP_BUTTON_MOTIONS).toEqual(['none', 'ripple', 'shine']);
    for (const patch of [{}, ...LP_BUTTON_MOTIONS.map((buttonMotion) => ({ buttonMotion }))]) {
      const config = withLp(editConfig, patch);
      expect(parseAr360Config(config)).toEqual({ ok: true, config });
      const tracking = withLp(itConfig, patch);
      expect(parseImageTrackingConfig(tracking)).toEqual({ ok: true, config: tracking });
    }
    const buttonMotion = 'bounce' as Lp['buttonMotion'];
    for (const result of [
      parseAr360Config(withLp(editConfig, { buttonMotion })),
      parseImageTrackingConfig(withLp(itConfig, { buttonMotion })),
    ]) {
      expect(result).toEqual({ ok: false, errors: [expect.stringMatching(/^lp\.buttonMotion: /)] });
    }
  });

  it('「設定に無い」と none は、変えていない扱いにする（ほかの「なし」と一緒でも）', () => {
    const none = { buttonMotion: 'none', entrance: 'none', pattern: 'none' } as const;
    expect(sameConfig(editConfig, withLp(editConfig, none))).toBe(true);
    expect(sameConfig(itConfig, withLp(itConfig, { buttonMotion: 'none' }))).toBe(true);
    expect(sameConfig(editConfig, withLp(editConfig, { buttonMotion: 'shine' }))).toBe(false);
  });
});

describe('開始ボタンの動きのページ（R1・R2・R6）', () => {
  it('選んだ動きの名前を LP に付け、省略と none では何も付けない', () => {
    for (const buttonMotion of ['ripple', 'shine'] as const) {
      for (const start of starts({ buttonMotion })) {
        expect([...start.classList]).toContain(`lp-go-${buttonMotion}`);
      }
    }
    for (const start of [...starts({}), ...starts({ buttonMotion: 'none' })]) {
      expect(start.className).not.toContain('lp-go-');
      expect(start.style.getPropertyValue('--lp-shine')).toBe('');
    }
  });

  it.each([
    ['#1E5BD6', '白'],
    ['#F2A541', '白'],
    // 白との比は #E1E1E1 が 1.31、#E2E2E2 が 1.29
    ['#E1E1E1', '白'],
    ['#E2E2E2', '黒'],
    ['#FFFFFF', '黒'],
    // 色の欄に打っている途中（キャンバスには、そのまま渡ることがある）
    ['#FF', '白'],
  ])('光の帯は、ボタンの色が %s のとき%s', (buttonColor, band) => {
    for (const start of starts({ buttonMotion: 'shine', buttonColor })) {
      expect(start.style.getPropertyValue('--lp-shine')).toBe(
        band === '白' ? 'rgba(255, 255, 255, 0.35)' : 'rgba(0, 0, 0, 0.16)',
      );
    }
  });

  it('輪の色はボタンの色なので、光の帯の色は付けない', () => {
    for (const start of starts({ buttonMotion: 'ripple' })) {
      expect(start.style.getPropertyValue('--lp-shine')).toBe('');
    }
  });

  it('LP の編集画面のキャンバスでも付ける', () => {
    const editor: PageEditor = {
      base: '/ar/x/',
      mode: 'lp',
      view: null,
      selected: null,
      revision: 0,
    };
    for (const start of starts({ buttonMotion: 'ripple' }, editor)) {
      expect([...start.classList]).toContain('lp-go-ripple');
    }
  });

  it('動きの見た目が CSS にあり、「視差効果を減らす」が ON なら付けない指定の中に書いてある', () => {
    const css = readFileSync('runtime/ar360.css', 'utf8');
    const block = /\/\* 開始ボタンの動き[\s\S]*?\n@media (.*) \{\n([\s\S]*?)\n\}\n/.exec(css);
    expect(block?.[1]).toBe('(prefers-reduced-motion: no-preference)');
    for (const motion of LP_BUTTON_MOTIONS.filter((m) => m !== 'none')) {
      expect(block?.[2]).toContain(`.lp-go-${motion} #go`);
      expect(css.split(`.lp-go-${motion} #go`)).toHaveLength(
        (block?.[2] ?? '').split(`.lp-go-${motion} #go`).length,
      );
    }
  });

  it('重ねた面は、押せる間だけ出し、編集画面でボタンを選んでいる間は出さない（R4・R6）', () => {
    const css = readFileSync('runtime/ar360.css', 'utf8');
    const layers = css.match(/\.lp-go-\w+ #go.*::after/g) ?? [];
    expect(layers).toHaveLength(4);
    for (const layer of layers) {
      expect(layer).toMatch(/#go:enabled:not\(\.editing-selected\)::after$/);
    }
  });
});
