import { describe, expect, it } from 'vitest';
import { FOUND_LIGHTS } from './config';
import { sampleFoundLight } from './foundLightSamples';

describe('見つけたときの光の見本（found-light-choice-samples.md の R1）', () => {
  it('すべての光に、前置きの付いた値がある', () => {
    expect(FOUND_LIGHTS).toEqual(['none', 'frame', 'sweep', 'ripple']);
    for (const light of FOUND_LIGHTS) {
      expect(sampleFoundLight(`foundlight-${light}`)).toBe(light);
    }
  });

  it('前置きの無い値・無い光・前置きだけの値・写真の枠の値には、見本を付けない', () => {
    const values = ['frame', 'none', 'foundlight-flash', 'foundlight-', 'xfoundlight-frame'];
    for (const value of [...values, 'frame-frame', 'any', '']) {
      expect(sampleFoundLight(value)).toBeUndefined();
    }
  });
});
