import { describe, expect, it } from 'vitest';
import type { Lp } from '../ar360/config';
import { lpTheme } from './theme';

const lp = {
  font: 'rounded',
  buttonRadius: 'pill',
  buttonColor: '#FFD84D',
  buttonTextColor: '#14213D',
} as Lp;

describe('lpTheme', () => {
  it('ボタンの色・形と書体を、body の属性にする', () => {
    expect(lpTheme(lp)).toEqual({
      classes: 'lp-font-rounded lp-btn-pill',
      style: '--lp-button: #FFD84D; --lp-button-text: #14213D',
    });
  });

  it.each([
    ['#FFFFFF', true],
    // 白との比は 1.248 と 1.26
    ['#E6E6E6', true],
    ['#E5E5E5', false],
    ['#000000', false],
  ])('ボタンの色 %s が白に近いかを見分ける', (buttonColor, pale) => {
    expect(lpTheme({ ...lp, buttonColor }).classes.includes('accent-pale')).toBe(pale);
  });
});
