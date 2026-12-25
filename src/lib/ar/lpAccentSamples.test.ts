import { describe, expect, it } from 'vitest';
import { LP_BUTTON_MOTIONS, LP_HEADING_MARKS } from '../ar360/config';
import { sampleLpAccent } from './lpAccentSamples';

describe('LP の見出しの飾りと開始ボタンの動きの見本（lp-accent-choice-samples.md）', () => {
  it('すべての飾りと動きに、前置きの付いた値がある', () => {
    for (const accent of LP_HEADING_MARKS) {
      expect(sampleLpAccent(`lphead-${accent}`)).toEqual({ field: 'lp.headingMark', accent });
    }
    for (const accent of LP_BUTTON_MOTIONS) {
      expect(sampleLpAccent(`lpgo-${accent}`)).toEqual({ field: 'lp.buttonMotion', accent });
    }
  });

  it('前置きの無い値・もう一方にしか無い値・前置きだけの値には、見本を付けない', () => {
    const values = ['marker', 'none', 'lphead-ripple', 'lpgo-rays', 'lphead-', 'lpgo-'];
    for (const value of [...values, 'xlphead-marker', 'lphead-ribbon', 'any', '']) {
      expect(sampleLpAccent(value)).toBeUndefined();
    }
  });
});
