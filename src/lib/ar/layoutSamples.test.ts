import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LAYOUT_TYPES } from '../ar360/config';
import { imageInfo } from '../images/imageInfo';
import { layoutSampleImage, sampleLayout } from './layoutSamples';

const layouts = LAYOUT_TYPES.filter((type) => type !== 'manual');

describe('並べ方の見本（layout-choice-samples.md）', () => {
  it('並べ方の型は、一周・弧・正面・ばらばら・らせん・個別に指定', () => {
    expect(LAYOUT_TYPES).toEqual(['ring', 'arc', 'front', 'scatter', 'spiral', 'manual']);
  });

  it('「1 つずつ場所を決める」を除く並べ方と、見本の画像が過不足なくそろっている（足し方は仕様書の「見本の画像の作り方」）', () => {
    const files = readdirSync(join(process.cwd(), 'public/layouts')).map((f) => `/layouts/${f}`);
    expect(files.sort()).toEqual(layouts.map(layoutSampleImage).sort());
  });

  it('見本の画像は 320×160 の JPEG で、1 枚 30 KB まで', () => {
    for (const layout of layouts) {
      const bytes = readFileSync(join(process.cwd(), 'public', layoutSampleImage(layout)));
      expect({ layout, ...imageInfo(bytes) }).toMatchObject({
        layout,
        type: 'jpeg',
        width: 320,
        height: 160,
      });
      expect(bytes.length).toBeLessThanOrEqual(30 * 1024);
    }
  });

  it('前置きの付いた並べ方の値だけを、並べ方の見本として扱う', () => {
    for (const type of ['ring', 'arc', 'front', 'scatter', 'spiral']) {
      expect(sampleLayout(`layout-${type}`)).toBe(type);
    }
    for (const value of [
      'ring',
      'layout-',
      'layout-manual',
      'layout-shelf',
      'layout-Ring',
      'my-layout-ring',
      '',
    ]) {
      expect(sampleLayout(value)).toBeUndefined();
    }
  });
});
