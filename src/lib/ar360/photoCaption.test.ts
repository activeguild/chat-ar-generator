import { describe, expect, it } from 'vitest';
import { captionBand } from '../../../runtime/ar360.js';

/** 1 文字の幅が文字の大きさと同じ書体（全角）で測ったふりをする */
const fullWidth = (count: number) => (fontSize: number) => fontSize * count;

describe('captionBand（写真の下に付ける文字の帯）', () => {
  it.each([
    [780, 1688],
    [1688, 780],
  ])('短い文字は、写真（%i×%i）の短い辺に合わせた大きさのまま', (width, height) => {
    const band = captionBand(width, height, fullWidth(8));
    expect(band.fontSize).toBeCloseTo(780 * 0.055, 5);
    // 文字の上下に、文字の半分より広い余白を取る
    expect(band.height).toBeGreaterThan(band.fontSize * 2);
    expect(Number.isInteger(band.height)).toBe(true);
  });

  it('全角 30 文字は、帯の幅の 9 割ちょうどまで縮める（1 行のまま、帯の高さは変えない）', () => {
    const short = captionBand(780, 1688, fullWidth(1));
    const long = captionBand(780, 1688, fullWidth(30));
    expect(long.fontSize * 30).toBeCloseTo(780 * 0.9, 5);
    expect(long.height).toBe(short.height);
  });

  it('9 割にちょうど収まる長さなら縮めない', () => {
    const base = 1000 * 0.055;
    const band = captionBand(1000, 1000, () => 900);
    expect(band.fontSize).toBeCloseTo(base, 5);
    expect(captionBand(1000, 1000, () => 901).fontSize).toBeLessThan(base);
  });
});
