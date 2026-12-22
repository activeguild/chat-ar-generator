import { describe, expect, it } from 'vitest';
import { isStrayTap } from '../../../runtime/ar360.js';

describe('isStrayTap（画面が切り替わった直後に続けて届いたタップか）', () => {
  it('切り替わってから 0.6 秒未満なら、切り替わる前の画面へのタップの続きとみなす', () => {
    expect(isStrayTap(1000, 1000)).toBe(true);
    expect(isStrayTap(1000, 1200)).toBe(true);
    expect(isStrayTap(1000, 1599)).toBe(true);
  });

  it('0.6 秒たったら、いまの画面へのタップとみなす', () => {
    expect(isStrayTap(1000, 1600)).toBe(false);
    expect(isStrayTap(1000, 1601)).toBe(false);
  });

  it('まだ一度も切り替わっていなければ、いつでもいまの画面へのタップとみなす', () => {
    expect(isStrayTap(null, 0)).toBe(false);
    expect(isStrayTap(null, 100)).toBe(false);
  });
});
