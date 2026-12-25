import { describe, expect, it } from 'vitest';
import { ENTRANCES } from '../ar360/config';
import { APPEARS } from '../imageTracking/config';
import { sampleEntrance } from './entranceSamples';

describe('物の登場のしかたの見本（entrance-choice-samples.md）', () => {
  it('360 度と画像トラッキングのすべての登場のしかたに、前置きの付いた値がある', () => {
    for (const entrance of ENTRANCES) {
      expect(sampleEntrance(`entrance-${entrance}`)).toEqual({
        field: 'features.entrance',
        entrance,
      });
    }
    for (const entrance of APPEARS) {
      expect(sampleEntrance(`appear-${entrance}`)).toEqual({ field: 'parts[].appear', entrance });
    }
  });

  it('前置きの無い値・もう一方の種類にしか無い値・前置きだけの値には、見本を付けない', () => {
    const values = ['drop', 'entrance-fade', 'appear-rise', 'entrance-', 'appear-', 'xappear-pop'];
    for (const value of [...values, 'motion-spin', 'any', '']) {
      expect(sampleEntrance(value)).toBeUndefined();
    }
  });
});
