import { describe, expect, it } from 'vitest';
import { OBJECT_MOTIONS } from '../ar360/config';
import { PART_MOTIONS } from '../imageTracking/config';
import { sampleMotion } from './motionSamples';

describe('物の揺れ方の見本（motion-choice-samples.md）', () => {
  it('360 度と画像トラッキングのすべての揺れ方に、前置きの付いた値がある', () => {
    for (const motion of [...OBJECT_MOTIONS, ...PART_MOTIONS]) {
      expect(sampleMotion(`motion-${motion}`)).toBe(motion);
    }
  });

  it('前置きの無い値・無い揺れ方・前置きだけの値には、見本を付けない', () => {
    for (const value of ['bounce', 'motion-spin', 'motion-', 'xmotion-bounce', 'any', '']) {
      expect(sampleMotion(value)).toBeUndefined();
    }
  });
});
