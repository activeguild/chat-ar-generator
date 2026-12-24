import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import { parseImageTrackingConfig } from '../imageTracking/config';
import { renderImageTrackingPage } from '../imageTracking/page';
import { LP_PATTERNS, type Lp, parseAr360Config } from './config';
import { sameConfig } from './editing';
import { renderAr360Page } from './page';

const solid: Lp['background'] = { type: 'solid', color: '#FFFFFF' };
const withLp = <T extends { lp: Lp }>(config: T, patch: Partial<Lp>): T => ({
  ...config,
  lp: { ...config.lp, background: solid, ...patch },
});
const pages = (patch: Partial<Lp>) =>
  [
    renderAr360Page(withLp(editConfig, patch)),
    renderImageTrackingPage(withLp(itConfig, patch)),
  ].map((html) => new DOMParser().parseFromString(html, 'text/html'));

describe('LP の模様の設定（lp-pattern.md の R1・R4）', () => {
  it('9 つの値と省略だけを受け付ける', () => {
    expect(LP_PATTERNS).toEqual([
      'none',
      'dots',
      'stripes',
      'check',
      'waves',
      'asanoha',
      'stars',
      'hearts',
      'confetti',
    ]);
    for (const patch of [{}, ...LP_PATTERNS.map((pattern) => ({ pattern }))]) {
      const config = withLp(editConfig, patch);
      expect(parseAr360Config(config)).toEqual({ ok: true, config });
      const it = withLp(itConfig, patch);
      expect(parseImageTrackingConfig(it)).toEqual({ ok: true, config: it });
    }
    const pattern = 'camouflage' as Lp['pattern'];
    for (const result of [
      parseAr360Config(withLp(editConfig, { pattern })),
      parseImageTrackingConfig(withLp(itConfig, { pattern })),
    ]) {
      expect(result).toEqual({ ok: false, errors: [expect.stringMatching(/^lp\.pattern: /)] });
    }
  });

  it('「設定に無い」と none は、変えていない扱いにする（動きの none と一緒でも）', () => {
    const none = { pattern: 'none', entrance: 'none' } as const;
    expect(sameConfig(withLp(editConfig, {}), withLp(editConfig, none))).toBe(true);
    expect(sameConfig(withLp(itConfig, {}), withLp(itConfig, { pattern: 'none' }))).toBe(true);
    expect(sameConfig(withLp(editConfig, {}), withLp(editConfig, { pattern: 'dots' }))).toBe(false);
  });
});

describe('LP の模様のページ（R1〜R3）', () => {
  const layers = (patch: Partial<Lp>) => pages(patch).map((doc) => doc.getElementById('lpPattern'));

  it('単色・グラデーションの背景で、文と部品の前（下の層）に、読み上げない要素を置く', () => {
    const gradient: Lp['background'] = { type: 'gradient', from: '#FFFFFF', to: '#EEEEEE' };
    for (const background of [solid, gradient]) {
      for (const layer of layers({ pattern: 'waves', background })) {
        expect(layer?.className).toBe('lp-pattern-waves');
        expect(layer?.getAttribute('aria-hidden')).toBe('true');
        expect(layer?.parentElement?.id).toBe('start');
        expect(layer?.nextElementSibling?.className).toBe('intro');
      }
    }
  });

  it('模様なし・画像かぼかしの背景では、要素を置かない', () => {
    const image: Lp['background'] = { type: 'image', file: 'image-1.jpg', dim: 0.3 };
    for (const patch of [
      {},
      { pattern: 'none' },
      { pattern: 'waves', background: image },
      { pattern: 'waves', background: { type: 'blurredPanorama' } },
    ] satisfies Partial<Lp>[]) {
      expect(layers(patch)).toEqual([null, null]);
    }
  });

  it('どの模様にも形があり、外部のファイルを読まない', () => {
    const css = readFileSync('runtime/ar360.css', 'utf8');
    for (const pattern of LP_PATTERNS.filter((p) => p !== 'none')) {
      const rule = css.slice(css.indexOf(`.lp-pattern-${pattern} {`)).split('}')[0] ?? '';
      expect(rule).toMatch(/--lp-tile: (url\("data:image\/svg\+xml,|[a-z-]*gradient\()/);
    }
  });
});
