import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BLOCK_NAMES } from '../../components/LpLayers/LpLayers';
import { imageInfo } from '../images/imageInfo';
import { LP_PART_TYPES, lpPartSampleImage, sampleLpPart } from './lpPartSamples';

describe('LP の部品の見本（editor-part-picker.md・lp-part-choice-samples.md）', () => {
  it('開始ボタンのほかの部品と、見本の画像が過不足なくそろっている（足し方は editor-part-picker.md の「見本の画像の作り方」）', () => {
    expect([...LP_PART_TYPES].sort()).toEqual(
      Object.keys(BLOCK_NAMES)
        .filter((type) => type !== 'button')
        .sort(),
    );
    const files = readdirSync(join(process.cwd(), 'public/lp-parts')).map((f) => `/lp-parts/${f}`);
    expect(files.sort()).toEqual(LP_PART_TYPES.map(lpPartSampleImage).sort());
  });

  it('見本の画像は 320×160 の JPEG で、30 KB まで（比率が違うと、画面で端が切れる）', () => {
    for (const part of LP_PART_TYPES) {
      const bytes = readFileSync(join(process.cwd(), 'public', lpPartSampleImage(part)));
      expect(bytes.length).toBeLessThanOrEqual(30 * 1024);
      expect({ part, ...imageInfo(bytes) }).toMatchObject({ part, width: 320, height: 160 });
    }
  });

  it('前置きの付いた、足せる部品の値だけを、部品の見本として扱う', () => {
    expect(sampleLpPart('lpblock-steps')).toBe('steps');
    expect(sampleLpPart('lpblock-howTo')).toBe('howTo');
    for (const value of [
      'steps',
      'lpblock-',
      'lpblock-button',
      'lpblock-howto',
      'my-lpblock-faq',
      'any',
      '',
    ]) {
      expect(sampleLpPart(value)).toBeUndefined();
    }
  });
});
