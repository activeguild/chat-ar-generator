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
  part({ type: 'link', label: '買う', url, ...more });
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

  it('同じ中身の部品の動きがどれも同じなら、数が変わっても残す', () => {
    const star = shape('star', { motion: 'float' });
    const { parts } = keepPartMotion([star, star], [shape('star'), shape('star'), shape('star')]);
    expect(parts).toEqual([star, star, star]);
  });

  it('同じ中身の部品で動きが違うときは、数が同じなら並びの順に残し、違えば外して知らせる', () => {
    const before = [shape('star', { motion: 'float' }), shape('star')];
    expect(keepPartMotion(before, [shape('star'), shape('star')]).parts).toEqual(before);
    expect(keepPartMotion(before, [shape('star')])).toEqual({
      parts: [shape('star')],
      notice: LOST('1. 3D の形'),
    });
  });

  it('中身を変えた部品には、同じ種類で並びの同じ前の部品の動きを残す', () => {
    const before = [text('新発売', { motion: 'pulse' }), shape('star', { motion: 'sway' })];
    const { parts, notice } = keepPartMotion(before, [text('発売中'), shape('heart')]);
    expect(parts).toEqual([
      text('発売中', { motion: 'pulse' }),
      shape('heart', { motion: 'sway' }),
    ]);
    expect(notice).toBe(KEPT('1. 発売中・2. 3D の形'));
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
