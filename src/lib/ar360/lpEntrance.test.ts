import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import { parseImageTrackingConfig } from '../imageTracking/config';
import { renderImageTrackingPage } from '../imageTracking/page';
import { type Lp, parseAr360Config } from './config';
import { sameConfig } from './editing';
import { type PageEditor, renderAr360Page } from './page';

const blocks: Lp['blocks'] = [
  { type: 'heading', text: '夜の森', size: 'large' },
  { type: 'spacer', size: 'small' },
  { type: 'text', text: '本文' },
  { type: 'button', text: '始める' },
  { type: 'howTo' },
];
const withLp = <T extends { lp: Lp }>(config: T, entrance?: Lp['entrance']): T => ({
  ...config,
  lp: { ...config.lp, blocks, ...(entrance !== undefined && { entrance }) },
});
const pages = (entrance?: Lp['entrance'], editor?: PageEditor) =>
  [
    renderAr360Page(withLp(editConfig, entrance), editor),
    renderImageTrackingPage(withLp(itConfig, entrance), editor),
  ].map((html) => new DOMParser().parseFromString(html, 'text/html'));
const parts = (doc: Document) => [...doc.querySelectorAll<HTMLElement>('.intro > *')];
const orders = (doc: Document) =>
  parts(doc).map((el) =>
    el.hasAttribute('data-lp-enter') ? el.style.getPropertyValue('--lp-order') : null,
  );

describe('LP の動きの設定（lp-entrance.md の R1・R5）', () => {
  it('none・fade・rise と省略だけを受け付ける', () => {
    for (const entrance of [undefined, 'none', 'fade', 'rise'] as const) {
      const config = withLp(editConfig, entrance);
      expect(parseAr360Config(config)).toEqual({ ok: true, config });
      const it = withLp(itConfig, entrance);
      expect(parseImageTrackingConfig(it)).toEqual({ ok: true, config: it });
    }
    const zoom = 'zoom' as Lp['entrance'];
    for (const result of [
      parseAr360Config(withLp(editConfig, zoom)),
      parseImageTrackingConfig(withLp(itConfig, zoom)),
    ]) {
      expect(result).toEqual({ ok: false, errors: [expect.stringMatching(/^lp\.entrance: /)] });
    }
  });

  it('「設定に無い」と none は、変えていない扱いにする', () => {
    expect(sameConfig(withLp(editConfig), withLp(editConfig, 'none'))).toBe(true);
    expect(sameConfig(withLp(itConfig), withLp(itConfig, 'none'))).toBe(true);
    expect(sameConfig(withLp(editConfig), withLp(editConfig, 'fade'))).toBe(false);
  });
});

describe('LP の動きのページ（R1・R2・R3・R5）', () => {
  it('部品に上からの順番を付け、開始ボタンと余白には付けない', () => {
    for (const entrance of ['fade', 'rise'] as const) {
      for (const doc of pages(entrance)) {
        expect(orders(doc)).toEqual(['0', null, '1', null, '2']);
        expect(doc.getElementById('start')?.className.split(' ')).toContain(`lp-enter-${entrance}`);
      }
    }
  });

  it('動きなし・省略では、いままでと同じ HTML にする', () => {
    for (const doc of [...pages(), ...pages('none')]) {
      expect(orders(doc)).toEqual([null, null, null, null, null]);
      expect(doc.getElementById('start')?.className).not.toContain('lp-enter');
      expect(parts(doc).every((el) => !el.hasAttribute('style'))).toBe(true);
    }
  });

  it('編集画面のキャンバスでは動かさない', () => {
    const editor: PageEditor = {
      base: '/ar/x/',
      mode: 'lp',
      view: null,
      selected: null,
      revision: 0,
    };
    for (const doc of pages('rise', editor)) {
      expect(orders(doc)).toEqual([null, null, null, null, null]);
      expect(doc.getElementById('start')?.className).not.toContain('lp-enter');
    }
  });
});
