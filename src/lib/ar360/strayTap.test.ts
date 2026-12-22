import { describe, expect, it } from 'vitest';
import { isStrayTap, pressTime } from '../../../runtime/ar360.js';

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

  it('切り替わる前に押し始めていれば、切り替わる前の画面へのタップとみなす', () => {
    expect(isStrayTap(1000, 900)).toBe(true);
  });

  it('まだ一度も切り替わっていなければ、いつでもいまの画面へのタップとみなす', () => {
    expect(isStrayTap(null, 0)).toBe(false);
    expect(isStrayTap(null, 100)).toBe(false);
  });
});

describe('pressTime（click の、押し始めた時刻）', () => {
  it('指・マウスの click は、離した時刻ではなく押し始めた時刻', () => {
    const start = pressTime(1, 1300, 1700);
    expect(start).toBe(1300);
    // カードが出て 0.3 秒後に押し、0.4 秒押したまま離しても、続けて押した分とみなす
    expect(isStrayTap(1000, start)).toBe(true);
  });

  it('キーで押した click（detail が 0）は、前に押した指の時刻を使わず、いまの時刻', () => {
    expect(pressTime(0, 1300, 1700)).toBe(1700);
  });

  it('押し始めが届いていない click（読み上げの機能など）は、いまの時刻', () => {
    expect(pressTime(1, null, 1700)).toBe(1700);
  });
});
