import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import type { Lp } from '../ar360/config';
import { keepLpEntrance } from './lpEntrance';

const lp = (entrance?: Lp['entrance']): Lp => ({
  ...editConfig.lp,
  ...(entrance !== undefined && { entrance }),
});

describe('keepLpEntrance（lp-entrance.md の R6）', () => {
  it('省いた書き出しでは前の動きを残し、やめ方を伝える', () => {
    for (const entrance of ['fade', 'rise'] as const) {
      expect(keepLpEntrance(lp(entrance), lp())).toEqual({
        lp: lp(entrance),
        notice: `lp.entrance（${entrance}）は書かれていなかったので、前の値を残しました。動きをやめるときは lp.entrance に "none" を書いてください。`,
      });
    }
  });

  it('書いた値はそのまま使う', () => {
    for (const entrance of ['none', 'fade'] as const) {
      expect(keepLpEntrance(lp('rise'), lp(entrance))).toEqual({ lp: lp(entrance), notice: '' });
    }
  });

  it('前の設定が無い・前も動きなしなら、何も足さず伝えない', () => {
    for (const previous of [null, lp(), lp('none')]) {
      expect(keepLpEntrance(previous, lp())).toEqual({ lp: lp(), notice: '' });
    }
  });
});
