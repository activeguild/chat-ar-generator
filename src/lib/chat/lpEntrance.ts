import type { Lp } from '../ar360/config';

/**
 * Claude が LP の動き（lp-entrance.md）を省いた書き出しに前の値を残し、残したことを Claude に伝える文を返す。
 * LP は AR の種類を変えても引き継ぐので、どちらの種類の書き出しにも使う
 */
export function keepLpEntrance(previous: Lp | null, next: Lp): { lp: Lp; notice: string } {
  const entrance = previous?.entrance;
  if (next.entrance !== undefined || entrance === undefined || entrance === 'none') {
    return { lp: next, notice: '' };
  }
  return {
    lp: { ...next, entrance },
    notice: `lp.entrance（${entrance}）は書かれていなかったので、前の値を残しました。動きをやめるときは lp.entrance に "none" を書いてください。`,
  };
}
