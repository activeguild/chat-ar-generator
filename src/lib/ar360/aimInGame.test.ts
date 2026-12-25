import { describe, expect, it, vi } from 'vitest';
import { aimInGame } from '../../../runtime/ar360.js';

// 0 は見つけ終えて「＋」の付いた物、1・2 はまだ見つけていない物
const waiting = (index: number) => index !== 0;
const aim = (at: {
  exact?: number | null;
  mark?: number | null;
  near?: number | null;
  nearMark?: number | null;
}) =>
  aimInGame({
    exact: at.exact ?? null,
    mark: at.mark ?? null,
    near: () => at.near ?? null,
    nearMark: () => at.nearMark ?? null,
    waiting,
  });

describe('見つけるゲームで、押した所の物を選ぶ（find-game-info.md の R3）', () => {
  it('「＋」を押したら、奥にまだ見つけていない物があっても「＋」の物を選ぶ', () => {
    expect(aim({ exact: 1, mark: 0 })).toBe(0);
    expect(aim({ exact: 0, mark: 0 })).toBe(0);
    expect(aim({ mark: 0, near: 1 })).toBe(0);
  });

  it('物の上なら、近くの別の物や「＋」のゆとりは見ない', () => {
    const near = vi.fn(() => 1);
    const nearMark = vi.fn(() => 0);
    expect(aimInGame({ exact: 2, mark: null, near, nearMark, waiting })).toBe(2);
    expect(aimInGame({ exact: 0, mark: null, near, nearMark, waiting })).toBe(0);
    expect(aimInGame({ exact: null, mark: 0, near, nearMark, waiting })).toBe(0);
    expect(near).not.toHaveBeenCalled();
    expect(nearMark).not.toHaveBeenCalled();
  });

  it('形から外れた所では、まだ見つけていない物を「＋」のゆとりより先に選ぶ', () => {
    expect(aim({ near: 1, nearMark: 0 })).toBe(1);
    expect(aim({ near: 0, nearMark: 0 })).toBe(0);
    expect(aim({ nearMark: 0 })).toBe(0);
  });

  it('近くに何も無ければ null', () => {
    expect(aim({})).toBeNull();
    expect(aim({ near: 0 })).toBe(0);
  });
});
