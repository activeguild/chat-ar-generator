import { describe, expect, it } from 'vitest';
import type { ImageTrackingPart } from '../imageTracking/config';
import { keepPartMotion } from './partMotion';

const at = { x: 0, y: 0, z: 0, size: 0.5, tilt: 0, appear: 'pop' } as const;
const part = (fields: object) => ({ ...at, ...fields }) as ImageTrackingPart;
const text = (value: string, more: object = {}) =>
  part({ type: 'text', text: value, color: '#FFFFFF', ...more });
const shape = (value: string, more: object = {}) =>
  part({ type: 'shape', shape: value, color: '#FF0000', spin: false, ...more });
const image = (file: string, more: object = {}) => part({ type: 'image', file, ...more });
const link = (url: string, more: object = {}) =>
  part({ type: 'link', label: '買う', url, color: '#2E6BE5', textColor: '#FFFFFF', ...more });
const card = part({ type: 'card', heading: '見出し' });

const KEPT = (names: string) =>
  `parts の motion は書かれていなかったので、前の動きを残しました（${names}）。やめるときは、その部品の motion に still を書いてください。`;
const LOST = (names: string) =>
  `前の動き（${names}）は、付いていた部品が無くなったか、どの部品のものか決められないので外れました。残すときは、その部品に motion を書いて、もう一度書き出してください。`;

describe('keepPartMotion（省いた動きの引き継ぎ。part-motion.md の R9）', () => {
  it('前の設定が無い・前に動きが無いときは、そのまま返す', () => {
    const next = [text('A', { motion: 'float' }), card, shape('star')];
    expect(keepPartMotion(null, next)).toEqual({ parts: next, notice: '' });
    expect(keepPartMotion([shape('star'), card], next)).toEqual({ parts: next, notice: '' });
  });

  it('still は動きの項目ごと消し、前の動きを戻さない', () => {
    expect(
      keepPartMotion([text('A', { motion: 'pulse' })], [text('A', { motion: 'still' })]),
    ).toEqual({ parts: [text('A')], notice: '' });
  });

  it('書き直した動きは、そのまま使う', () => {
    const next = [text('A', { motion: 'sway' })];
    expect(keepPartMotion([text('A', { motion: 'pulse' })], next)).toEqual({
      parts: next,
      notice: '',
    });
  });

  it.each([
    ['文字', text('A'), '2. A'],
    ['3D の形', shape('star'), '2. 3D の形'],
    ['画像', image('image-2.png'), '2. 画像'],
    ['リンクのボタン', link('https://example.com/'), '2. 買う'],
  ])('%s: 場所や大きさ・並びが変わっても、同じ部品に前の動きを残して知らせる', (_, same, name) => {
    const before = [{ ...same, motion: 'pulse' } as ImageTrackingPart, card];
    const { parts, notice } = keepPartMotion(before, [card, { ...same, size: 1, x: 0.5 }]);
    expect(parts).toEqual([card, { ...same, size: 1, x: 0.5, motion: 'pulse' }]);
    expect(notice).toBe(KEPT(name));
  });

  it('足した同じ形には付けない（どれが元の部品か決められるとき）', () => {
    const star = shape('star', { motion: 'float' });
    const { parts, notice } = keepPartMotion([star], [shape('star'), shape('star', { x: 1 })]);
    expect(parts).toEqual([star, shape('star', { x: 1 })]);
    expect(notice).toBe(KEPT('1. 3D の形'));
  });

  it('同じ形が 2 つあって並びだけが入れ替わったら、場所の同じ部品に残す', () => {
    const left = shape('star', { x: -0.5, motion: 'float' });
    const right = shape('star', { x: 0.5 });
    const { parts } = keepPartMotion([left, right], [right, shape('star', { x: -0.5 })]);
    expect(parts).toEqual([right, left]);
  });

  it('どの部品のものか決められない動きは、付けずに知らせる', () => {
    const before = [shape('star', { x: -0.5, motion: 'float' }), shape('star', { x: 0.5 })];
    const next = [shape('star', { x: 0.1 }), shape('star', { x: 0.9 })];
    expect(keepPartMotion(before, next)).toEqual({ parts: next, notice: LOST('1. 3D の形') });
  });

  it('同じ形の 1 つを消し、残りに動きを書いていれば、外れたとは知らせない', () => {
    const before = [shape('star', { x: -0.5, motion: 'float' }), shape('star', { x: 0.5 })];
    expect(keepPartMotion(before, [shape('star', { x: 0, motion: 'float' })])).toEqual({
      parts: [shape('star', { x: 0, motion: 'float' })],
      notice: '',
    });
    expect(keepPartMotion(before, [shape('star', { x: 0, motion: 'still' })])).toEqual({
      parts: [shape('star', { x: 0 })],
      notice: '',
    });
  });

  it('外れた動きのほうが、書き直した動きより多ければ知らせる', () => {
    const before = [
      shape('star', { x: -0.5, motion: 'float' }),
      shape('star', { x: 0.5, motion: 'sway' }),
    ];
    const next = [shape('star', { motion: 'float' })];
    expect(keepPartMotion(before, next)).toEqual({
      parts: next,
      notice: LOST('1. 3D の形・2. 3D の形'),
    });
  });

  it('まとめてずらした部品の 1 つにだけ動きを書いたときは、隣の動きを付けずに知らせる', () => {
    const next = [shape('star', { x: 0.5 }), shape('star', { x: 1, motion: 'bounce' })];
    const float = shape('star', { x: 0, motion: 'float' });
    expect(keepPartMotion([float, shape('star', { x: 0.5 })], next)).toEqual({
      parts: next,
      notice: LOST('1. 3D の形'),
    });
    expect(keepPartMotion([float, shape('star', { x: 0.5, motion: 'sway' })], next)).toEqual({
      parts: next,
      notice: LOST('1. 3D の形・2. 3D の形'),
    });
  });

  it('文だけを変えた部品には、同じ場所なら前の動きを残し、別に足した文字には付けない', () => {
    const before = [text('新発売', { motion: 'pulse' })];
    const note = text('※写真はイメージです', { y: -0.5 });
    const { parts, notice } = keepPartMotion(before, [text('発売中'), note]);
    expect(parts).toEqual([text('発売中', { motion: 'pulse' }), note]);
    expect(notice).toBe(KEPT('1. 発売中'));
    expect(keepPartMotion(before, [note])).toEqual({ parts: [note], notice: LOST('1. 新発売') });
  });

  it.each([
    ['前に同じ場所の文字が 2 つ', [text('A', { motion: 'pulse' }), text('B')], [text('C')]],
    ['後に同じ場所の文字が 2 つ', [text('A', { motion: 'pulse' })], [text('B'), text('C')]],
    [
      '元の文字がほかの場所に 2 つある',
      [text('A', { motion: 'pulse' })],
      [text('B'), text('A', { x: 1 }), text('A', { x: 1, y: 1 })],
    ],
    [
      '前からある文字が動いてきた',
      [text('A', { motion: 'pulse' }), text('B', { x: 1 }), text('B', { x: 1, y: 1 })],
      [text('B')],
    ],
  ])('文が変わって紛らわしいとき（%s）は、付けずに知らせる', (_, before, next) => {
    expect(keepPartMotion(before, next)).toEqual({ parts: next, notice: LOST('1. A') });
  });

  it('動きの付いた部品が無くなったら、外れたことを知らせる', () => {
    expect(keepPartMotion([text('A', { motion: 'pulse' }), card], [card])).toEqual({
      parts: [card],
      notice: LOST('1. A'),
    });
  });

  it('無くなった部品の動きを、ほかの部品に書き直していれば知らせない', () => {
    const next = [text('B', { motion: 'pulse' })];
    expect(keepPartMotion([text('A', { motion: 'pulse' })], next)).toEqual({
      parts: next,
      notice: '',
    });
  });
});
