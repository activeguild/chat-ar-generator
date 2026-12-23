import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PRESET_IDS } from '../ar360/config';
import { imageInfo } from '../images/imageInfo';
import { IMAGE_TRACKING_PRESET_IDS } from '../imageTracking/config';
import { offersPresets, presetSampleImage } from './presetSamples';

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

  it('選択肢の値がすべてプリセットのときだけ、型を選ぶ質問として扱う', () => {
    const offers = (...values: string[]) =>
      offersPresets(values.map((value) => ({ label: value, value })));
    expect(offers('treasureHunt')).toBe(true);
    expect(offers('treasureHunt', 'popOut', 'fireworks')).toBe(true);
    expect(offers('fireworks', 'none')).toBe(false);
    expect(offers('treasureHunt', 'any')).toBe(false);
    expect(offers('TreasureHunt')).toBe(false);
    expect(offers()).toBe(false);
  });
});
