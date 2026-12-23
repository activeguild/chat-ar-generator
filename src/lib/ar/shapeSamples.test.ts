import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { OBJECT_SHAPES } from '../ar360/config';
import { sampleShape, shapeSampleImage } from './shapeSamples';

describe('形の見本（shape-choice-samples.md）', () => {
  it('置ける形と、見本の画像が過不足なくそろっている（足し方は仕様書の「見本の画像の作り方」）', () => {
    const files = readdirSync(join(process.cwd(), 'public/shapes')).map((f) => `/shapes/${f}`);
    expect(files.sort()).toEqual(OBJECT_SHAPES.map(shapeSampleImage).sort());
  });

  it('前置きの付いた形の値だけを、形の見本として扱う', () => {
    expect(sampleShape('shape-star')).toBe('star');
    expect(sampleShape('shape-christmasTree')).toBe('christmasTree');
    for (const value of [
      'star',
      'shape-',
      'shape-tree',
      'shape-Star',
      'my-shape-star',
      'any',
      '',
    ]) {
      expect(sampleShape(value)).toBeUndefined();
    }
  });
});
