import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AMBIENT_TYPES } from '../ar360/config';
import { imageInfo } from '../images/imageInfo';
import { ambientSampleImage, sampleAmbient } from './ambientSamples';

describe('周囲の演出の見本（ambient-choice-samples.md）', () => {
  it('周囲の演出と、見本の画像が過不足なくそろっている（足し方は仕様書の「見本の画像の作り方」）', () => {
    const files = readdirSync(join(process.cwd(), 'public/ambients')).map((f) => `/ambients/${f}`);
    expect(files.sort()).toEqual(AMBIENT_TYPES.map(ambientSampleImage).sort());
  });

  it('見本の画像は 320×160 の JPEG で、1 枚 30 KB まで', () => {
    for (const type of AMBIENT_TYPES) {
      const bytes = readFileSync(join(process.cwd(), 'public', ambientSampleImage(type)));
      expect({ ambient: type, ...imageInfo(bytes) }).toMatchObject({
        ambient: type,
        type: 'jpeg',
        width: 320,
        height: 160,
      });
      expect(bytes.length).toBeLessThanOrEqual(30 * 1024);
    }
  });

  it('前置きの付いた演出の値だけを、演出の見本として扱う', () => {
    expect(sampleAmbient('particle-snow')).toBe('snow');
    expect(sampleAmbient('particle-shootingStars')).toBe('shootingStars');
    for (const value of [
      'snow',
      'particle-',
      'particle-none',
      'particle-fog',
      'particle-Snow',
      'my-particle-snow',
      '',
    ]) {
      expect(sampleAmbient(value)).toBeUndefined();
    }
  });
});
