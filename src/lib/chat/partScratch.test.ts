import { describe, expect, it } from 'vitest';
import type { ImageTrackingPart } from '../imageTracking/config';
import { keepPartScratch } from './partScratch';

const at = { x: 0, y: 0, z: 0, size: 0.5, tilt: 0, appear: 'pop' } as const;
const part = (fields: object) => ({ ...at, ...fields }) as ImageTrackingPart;
const text = (value: string, more: object = {}) =>
  part({ type: 'text', text: value, color: '#FFFFFF', ...more });
const image = (file: string, more: object = {}) => part({ type: 'image', file, ...more });
const star = part({ type: 'shape', shape: 'star', color: '#FF0000', spin: false });

describe('keepPartScratch（省いた「こすって出す」の引き継ぎ。part-scratch.md の R10）', () => {
  it('前の設定が無いときは、そのまま返す', () => {
    const next = [text('10% OFF', { scratch: true }), star];
    expect(keepPartScratch(null, next)).toEqual({ parts: next, notice: '' });
  });

  it.each([
    ['大きさを変えた文字', text('10% OFF'), text('10% OFF', { size: 1 }), '1. 10% OFF'],
    ['文を書き直した文字', text('10% OFF'), text('20% OFF'), '1. 20% OFF'],
    [
      '動きを付けた画像',
      image('image-2.png'),
      image('image-2.png', { motion: 'float' }),
      '1. 画像',
    ],
  ])('%s: 省くと前の値を残し、残したことと消し方を伝える', (_, before, after, name) => {
    const { parts, notice } = keepPartScratch(
      [{ ...before, scratch: true } as ImageTrackingPart],
      [after, star],
    );
    expect(parts).toEqual([{ ...after, scratch: true }, star]);
    expect(notice).toBe(
      `parts の scratch は書かれていなかったので、前の「こすって出す」を残しました（${name}）。やめるときは、その部品の scratch に false を書いてください。`,
    );
  });

  it('false は項目ごと消し、前の値を戻さない', () => {
    expect(
      keepPartScratch([text('10% OFF', { scratch: true })], [text('10% OFF', { scratch: false })]),
    ).toEqual({ parts: [text('10% OFF')], notice: '' });
  });

  it('同じ文字が 2 つあって、どちらのものか決められないときは、どちらにも付けずに伝える', () => {
    const before = [text('特典', { scratch: true }), text('特典', { x: 1 })];
    const next = [text('特典', { y: 1, size: 1 }), text('特典', { x: 0.7, y: -1, size: 0.3 })];
    const { parts, notice } = keepPartScratch(before, next);
    expect(parts).toEqual(next);
    expect(notice).toContain('前の「こすって出す」（1. 特典）は');
  });

  it('隠していた部品が無くなったら、外れたことを伝える', () => {
    const { parts, notice } = keepPartScratch([text('10% OFF', { scratch: true })], [star]);
    expect(parts).toEqual([star]);
    expect(notice).toBe(
      '前の「こすって出す」（1. 10% OFF）は、付いていた部品が無くなったか、どの部品のものか決められないので外れました。残すときは、その部品に scratch を書いて、もう一度書き出してください。',
    );
  });
});
