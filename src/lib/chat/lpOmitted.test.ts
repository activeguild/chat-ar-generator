import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import type { Lp } from '../ar360/config';
import { keepLpOmitted } from './lpOmitted';

const lp = (entrance?: Lp['entrance']): Lp => ({
  ...editConfig.lp,
  ...(entrance !== undefined && { entrance }),
});

describe('keepLpOmitted（lp-entrance.md の R6）', () => {
  it('省いた書き出しでは前の動きを残し、やめ方を伝える', () => {
    for (const entrance of ['fade', 'rise'] as const) {
      expect(keepLpOmitted(lp(entrance), lp())).toEqual({
        lp: lp(entrance),
        notice: `lp.entrance（${entrance}）は書かれていなかったので、前の値を残しました。動きをやめるときは lp.entrance に "none" を書いてください。`,
      });
    }
  });

  it('書いた値はそのまま使う', () => {
    for (const entrance of ['none', 'fade'] as const) {
      expect(keepLpOmitted(lp('rise'), lp(entrance))).toEqual({ lp: lp(entrance), notice: '' });
    }
  });

  it('前の設定が無い・前も動きなしなら、何も足さず伝えない', () => {
    for (const previous of [null, lp(), lp('none')]) {
      expect(keepLpOmitted(previous, lp())).toEqual({ lp: lp(), notice: '' });
    }
  });
});

describe('keepLpOmitted（lp-pattern.md の R7）', () => {
  const KEPT =
    'lp.pattern（waves）は書かれていなかったので、前の値を残しました。模様をやめるときは lp.pattern に "none" を書いてください。';
  const waves: Lp = { ...lp(), pattern: 'waves' };

  it('省いた書き出しでは前の模様を残し、やめ方を伝える', () => {
    expect(keepLpOmitted(waves, lp())).toEqual({ lp: waves, notice: KEPT });
  });

  it('書いた値はそのまま使い、前が「なし」なら何も足さない', () => {
    const none: Lp = { ...lp(), pattern: 'none' };
    expect(keepLpOmitted(waves, none)).toEqual({ lp: none, notice: '' });
    expect(keepLpOmitted(none, lp())).toEqual({ lp: lp(), notice: '' });
  });

  it('動きも模様も省いたら、両方を残して両方を伝える', () => {
    const both: Lp = { ...lp('rise'), pattern: 'waves' };
    const { lp: kept, notice } = keepLpOmitted(both, lp());
    expect(kept).toEqual(both);
    expect(notice).toContain('lp.entrance（rise）は');
    expect(notice).toContain(KEPT);
  });
});

describe('keepLpOmitted（lp-button-motion.md の R7）', () => {
  it('省いた書き出しでは前のボタンの動きを残し、やめ方を伝える', () => {
    for (const buttonMotion of ['ripple', 'shine'] as const) {
      const previous: Lp = { ...lp(), buttonMotion };
      expect(keepLpOmitted(previous, lp())).toEqual({
        lp: previous,
        notice: `lp.buttonMotion（${buttonMotion}）は書かれていなかったので、前の値を残しました。ボタンの動きをやめるときは lp.buttonMotion に "none" を書いてください。`,
      });
    }
  });

  it('書いた値はそのまま使い、前が「なし」なら何も足さない', () => {
    const none: Lp = { ...lp(), buttonMotion: 'none' };
    expect(keepLpOmitted({ ...lp(), buttonMotion: 'shine' }, none)).toEqual({
      lp: none,
      notice: '',
    });
    expect(keepLpOmitted(none, lp())).toEqual({ lp: lp(), notice: '' });
  });
});

describe('keepLpOmitted（lp-heading-mark.md の R7）', () => {
  it('省いた書き出しでは前の見出しの飾りを残し、やめ方を伝える。none を書けばやめる', () => {
    const previous: Lp = { ...lp(), headingMark: 'rays' };
    expect(keepLpOmitted(previous, lp())).toEqual({
      lp: previous,
      notice:
        'lp.headingMark（rays）は書かれていなかったので、前の値を残しました。見出しの飾りをやめるときは lp.headingMark に "none" を書いてください。',
    });
    const none: Lp = { ...lp(), headingMark: 'none' };
    expect(keepLpOmitted(previous, none)).toEqual({ lp: none, notice: '' });
    expect(keepLpOmitted(none, lp())).toEqual({ lp: lp(), notice: '' });
  });
});
