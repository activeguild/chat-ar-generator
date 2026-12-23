import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PRESET_IDS } from '../ar360/config';
import { imageInfo } from '../images/imageInfo';
import { IMAGE_TRACKING_PRESET_IDS } from '../imageTracking/config';
import { presetSampleImage, samplePreset } from './presetSamples';

const ids = [...PRESET_IDS, ...IMAGE_TRACKING_PRESET_IDS];

describe('プリセットの見本（preset-choice-samples.md）', () => {
  it('プリセットと、見本の画像が過不足なくそろっている（足し方は仕様書の「見本の画像の作り方」）', () => {
    const files = readdirSync(join(process.cwd(), 'public/presets')).map((f) => `/presets/${f}`);
    expect(files.sort()).toEqual(ids.map(presetSampleImage).sort());
  });

  it('見本の画像は 320×160 の JPEG（比率が違うと、画面で端が切れる）', () => {
    for (const id of ids) {
      const bytes = readFileSync(join(process.cwd(), 'public', presetSampleImage(id)));
      expect({ id, ...imageInfo(bytes) }).toMatchObject({ id, width: 320, height: 160 });
    }
  });

  it('前置きの付いたプリセットの値だけを、型の見本として扱う（機能の fireworks などと紛れない）', () => {
    expect(samplePreset('preset-treasureHunt')).toBe('treasureHunt');
    expect(samplePreset('preset-fireworks')).toBe('fireworks');
    for (const value of [
      'treasureHunt',
      'fireworks',
      'preset-',
      'preset-night',
      'preset-TreasureHunt',
      'my-preset-popOut',
      'shape-star',
      '',
    ]) {
      expect(samplePreset(value)).toBeUndefined();
    }
  });
});
