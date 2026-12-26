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

  it('どの種類の部品にも順番を付け、元の属性は残す。よくある質問・開催概要・流れ・写真の並び・紹介の一覧・数字・見比べる写真・お客様の声・ロゴの並び・予定表の中の組には付けない', () => {
    const all: Lp['blocks'] = [
      { type: 'logo', file: 'image-2.png', alt: 'ロゴ' },
      { type: 'heading', text: '夜の森', size: 'large' },
      { type: 'image', file: 'image-3.jpg', width: 'full', rounded: true, alt: '森' },
      { type: 'text', text: '本文' },
      { type: 'list', items: ['1 行目'] },
      { type: 'spacer', size: 'small' },
      { type: 'button', text: '始める' },
      { type: 'howTo' },
      { type: 'note', text: '注意' },
      { type: 'divider' },
      { type: 'share', text: '教える' },
      { type: 'faq', questions: [{ question: '料金は', answer: '無料' }] },
      { type: 'overview', rows: [{ label: '期間', value: '今月末まで' }] },
      {
        type: 'steps',
        steps: [
          { title: '体験する', detail: '' },
          { title: '見せる', detail: '店頭で' },
        ],
      },
      {
        type: 'photos',
        photos: [
          { file: 'image-4.jpg', caption: '店内' },
          { file: 'image-5.jpg', caption: '' },
        ],
      },
      { type: 'callout', title: '来場特典', text: '受付で', look: 'filled' },
      { type: 'lineup', entries: [{ file: '', name: 'コーヒー', sub: '', detail: '' }] },
      { type: 'stats', figures: [{ value: '50 年', label: '創業' }] },
      {
        type: 'compare',
        before: 'image-1.jpg',
        beforeLabel: '昔',
        after: 'image-2.png',
        afterLabel: '今',
        shape: 'wide',
        caption: '駅前',
      },
      { type: 'voices', voices: [{ text: '楽しい', by: '来場者' }] },
      {
        type: 'logos',
        title: '協賛',
        logos: ['image-1.jpg', 'image-2.png'].map((file) => ({ file, name: '' })),
        plate: true,
      },
      {
        type: 'schedule',
        plans: ['10:00', '11:00'].map((time) => ({ time, title: '開場', detail: '受付' })),
      },
    ];
    const render = (entrance: Lp['entrance']) =>
      new DOMParser().parseFromString(
        renderAr360Page({ ...editConfig, lp: { ...editConfig.lp, blocks: all, entrance } }),
        'text/html',
      );
    const doc = render('rise');
    expect(orders(doc)).toEqual([
      '0',
      '1',
      '2',
      '3',
      '4',
      null,
      null,
      '5',
      '6',
      '7',
      '8',
      '9',
      '10',
      '11',
      '12',
      '13',
      '14',
      '15',
      '16',
      '17',
      '18',
      '19',
    ]);
    expect(doc.querySelectorAll('[data-lp-enter]')).toHaveLength(20);
    for (const el of parts(doc)) {
      el.removeAttribute('data-lp-enter');
      el.removeAttribute('style');
    }
    expect(parts(doc).map((el) => el.outerHTML)).toEqual(
      parts(render('none')).map((el) => el.outerHTML),
    );
  });

  it('動きなし・省略では、いままでと同じ HTML にする', () => {
    for (const doc of [...pages(), ...pages('none')]) {
      expect(orders(doc)).toEqual([null, null, null, null, null]);
      expect(doc.getElementById('start')?.className).not.toContain('lp-enter');
      expect(parts(doc).every((el) => !el.hasAttribute('style'))).toBe(true);
    }
  });

  it.each(['lp', 'scene'] as const)('編集画面（%s）では動かさない', (mode) => {
    const editor: PageEditor = {
      base: '/ar/x/',
      mode,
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
