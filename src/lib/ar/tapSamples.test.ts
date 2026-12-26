import { describe, expect, it } from 'vitest';
import { TAP_BURSTS } from '../ar360/config';
import { TAP_TYPES } from '../imageTracking/config';
import { sampleTap } from './tapSamples';

describe('物を押したときの演出の見本（tap-choice-samples.md の R1）', () => {
  it('360 度と画像トラッキングのすべての演出に、前置きの付いた値がある', () => {
    expect(TAP_BURSTS).toEqual([
      'none',
      'confetti',
      'sparkle',
      'hearts',
      'stars',
      'petals',
      'notes',
    ]);
    for (const tap of TAP_BURSTS) {
      expect(sampleTap(`tapburst-${tap}`)).toEqual({ field: 'features.tap', tap, falls: false });
    }
    for (const tap of ['none', ...TAP_TYPES]) {
      expect(sampleTap(`tapfall-${tap}`)).toEqual({ field: 'features.tap.type', tap, falls: true });
    }
  });

  it('前置きの無い値・無い演出・前置きだけの値には、見本を付けない', () => {
    const values = [
      'confetti',
      'none',
      'tapburst-snow',
      'tapfall-petals',
      'tapfall-notes',
      'tapburst-',
      'tapfall-',
    ];
    for (const value of [...values, 'xtapburst-stars', 'tapsound-bell', 'any', '']) {
      expect(sampleTap(value)).toBeUndefined();
    }
  });
});
