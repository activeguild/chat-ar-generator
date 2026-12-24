import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LP_PATTERNS } from '../ar360/config';
import { imageInfo } from '../images/imageInfo';
import { patternSampleImage, samplePattern } from './patternSamples';

const patterns = LP_PATTERNS.filter((p) => p !== 'none');

describe('LP の背景の模様の見本（pattern-choice-samples.md）', () => {
  it('「なし」を除く模様と、見本の画像が過不足なくそろっている（足し方は仕様書の「見本の画像の作り方」）', () => {
    const files = readdirSync(join(process.cwd(), 'public/patterns')).map((f) => `/patterns/${f}`);
    expect(files.sort()).toEqual(patterns.map(patternSampleImage).sort());
  });

  it('見本の画像は 320×160 の JPEG で、1 枚 30 KB まで', () => {
    for (const pattern of patterns) {
      const bytes = readFileSync(join(process.cwd(), 'public', patternSampleImage(pattern)));
      expect({ pattern, ...imageInfo(bytes) }).toMatchObject({
        pattern,
        type: 'jpeg',
        width: 320,
        height: 160,
      });
      expect(bytes.length).toBeLessThanOrEqual(30 * 1024);
    }
  });

  it('前置きの付いた模様の値だけを、模様の見本として扱う', () => {
    expect(samplePattern('pattern-dots')).toBe('dots');
    expect(samplePattern('pattern-confetti')).toBe('confetti');
    for (const value of [
      'dots',
      'pattern-',
      'pattern-none',
      'pattern-camouflage',
      'pattern-Dots',
      'my-pattern-dots',
      'particle-confetti',
      '',
    ]) {
      expect(samplePattern(value)).toBeUndefined();
    }
  });
});
