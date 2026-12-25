import { describe, expect, it } from 'vitest';
import { AMBIENT_SOUNDS } from '../ar360/config';
import { sampleSound } from './soundSamples';

describe('sampleSound（sound-choice-samples.md の R1）', () => {
  it('sound- を付けた環境音の値だけを受け付ける', () => {
    for (const sound of AMBIENT_SOUNDS.filter((s) => s !== 'none')) {
      expect(sampleSound(`sound-${sound}`)).toBe(sound);
      expect(sampleSound(sound)).toBeUndefined();
    }
    for (const value of ['sound-none', 'sound-crowd', 'sound-', 'particle-rain', 'any']) {
      expect(sampleSound(value)).toBeUndefined();
    }
  });
});
