import { describe, expect, it } from 'vitest';
import { itConfig } from '../../../test/imageTrackingConfig';
import type { UploadedImage } from '../projects/types';
import { imagePlaces, isAtPlace, PLACE_NAMES } from './placement';

const image = (width: number, height: number): UploadedImage => ({
  file: 'image-1.jpg',
  width,
  height,
  bytes: 1,
});

describe('imagePlaces（part-place-picker.md の R2）', () => {
  it('左上から順に、画像を縦横 3 等分したます目の真ん中を返す', () => {
    expect(imagePlaces(itConfig, [image(2000, 3000)])).toEqual([
      { name: '左上', x: -0.33, y: 0.5 },
      { name: '上', x: 0, y: 0.5 },
      { name: '右上', x: 0.33, y: 0.5 },
      { name: '左', x: -0.33, y: 0 },
      { name: '中央', x: 0, y: 0 },
      { name: '右', x: 0.33, y: 0 },
      { name: '左下', x: -0.33, y: -0.5 },
      { name: '下', x: 0, y: -0.5 },
      { name: '右下', x: 0.33, y: -0.5 },
    ]);
    expect(PLACE_NAMES).toHaveLength(9);
  });

  it('横長の画像では、縦の幅が狭くなる', () => {
    expect(imagePlaces(itConfig, [image(1600, 1200)])?.[6]).toEqual({
      name: '左下',
      x: -0.33,
      y: -0.25,
    });
  });

  it.each([
    [2160, 1.5],
    [2150, 1.49],
  ])('細長い画像（480×%i）では、設定の範囲（1.5）で止める', (height, y) => {
    const places = imagePlaces(itConfig, [image(480, height)]);
    expect(places?.[1]).toEqual({ name: '上', x: 0, y });
    expect(places?.[7]).toEqual({ name: '下', x: 0, y: -y });
  });

  it('範囲を超える細長い画像でも 1.5 のまま', () => {
    expect(imagePlaces(itConfig, [image(480, 4096)])?.[1]?.y).toBe(1.5);
  });

  it('かざす画像が一覧に無ければ null', () => {
    expect(imagePlaces(itConfig, [{ ...image(400, 400), file: 'image-2.png' }])).toBeNull();
  });
});

describe('isAtPlace（R3）', () => {
  const place = { name: '右上', x: 0.33, y: 0.5 } as const;
  it.each([
    [{ x: 0.33, y: 0.5 }, true],
    [{ x: 0.334, y: 0.496 }, true],
    [{ x: 0.34, y: 0.5 }, false],
    [{ x: 0.33, y: 0.49 }, false],
    [{ x: Number.NaN, y: 0.5 }, false],
  ])('%j なら %s', (at, expected) => {
    expect(isAtPlace(at, place)).toBe(expected);
  });

  it('-0 と 0 は同じ所とみなす', () => {
    expect(isAtPlace({ x: -0.001, y: 0 }, { x: 0, y: 0 })).toBe(true);
  });
});
