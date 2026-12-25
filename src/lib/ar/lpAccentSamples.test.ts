import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LP_BUTTON_MOTIONS, LP_HEADING_MARKS } from '../ar360/config';
import { buttonMotionSample, headingMarkSample, sampleLpAccent } from './lpAccentSamples';

describe('LP の見出しの飾りと開始ボタンの動きの見本（lp-accent-choice-samples.md）', () => {
  it('すべての飾りと動きに、前置きの付いた値がある', () => {
    for (const accent of LP_HEADING_MARKS) {
      expect(headingMarkSample(accent)).toBe(`lphead-${accent}`);
      expect(sampleLpAccent(`lphead-${accent}`)).toEqual({ field: 'lp.headingMark', accent });
    }
    for (const accent of LP_BUTTON_MOTIONS) {
      expect(buttonMotionSample(accent)).toBe(`lpgo-${accent}`);
      expect(sampleLpAccent(`lpgo-${accent}`)).toEqual({ field: 'lp.buttonMotion', accent });
    }
  });

  it('前置きの無い値・もう一方にしか無い値・前置きだけの値には、見本を付けない', () => {
    const values = ['marker', 'none', 'lphead-ripple', 'lpgo-rays', 'lphead-', 'lpgo-'];
    for (const value of [...values, 'xlphead-marker', 'lphead-ribbon', 'any', '']) {
      expect(sampleLpAccent(value)).toBeUndefined();
    }
  });

  it('見本の動きの周期・輪の幅・光の動く範囲は、書き出したページと同じ（R2）', () => {
    const page = readFileSync('runtime/ar360.css', 'utf8');
    const sample = readFileSync('src/components/SampleChoices/SampleChoices.module.scss', 'utf8');
    const values = (css: string, name: string) => {
      const motion = css.split(`animation: ${name} `)[1]?.split(';')[0];
      const frames = css.slice(css.indexOf(`@keyframes ${name} `)).split(/\n {2}\}/)[0] ?? '';
      return [motion, frames.match(/0 0 0 [1-9]\d*px/)?.[0], frames.match(/-30% 0/)?.[0]];
    };
    expect(values(page, 'lp-go-ripple')).toEqual([
      '2.4s ease-out infinite',
      '0 0 0 10px',
      undefined,
    ]);
    expect(values(page, 'lp-go-shine')).toEqual(['3.6s ease-in-out infinite', undefined, '-30% 0']);
    expect(values(sample, 'accent-ripple')).toEqual(values(page, 'lp-go-ripple'));
    expect(values(sample, 'accent-shine')).toEqual(values(page, 'lp-go-shine'));
  });
});
