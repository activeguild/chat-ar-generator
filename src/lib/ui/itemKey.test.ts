import { describe, expect, it } from 'vitest';
import { inheritKey, itemKey } from './itemKey';

describe('itemKey（設定に ID の無い物の、画面の中だけの ID）', () => {
  it('同じ物には同じ ID、中身が同じでも別の物には別の ID を付ける', () => {
    const [a, b] = [{ label: '' }, { label: '' }];
    expect(itemKey(a)).toBe(itemKey(a));
    expect(itemKey(b)).not.toBe(itemKey(a));
  });

  it('直した物には、直す前の物の ID を引き継ぎ、そのまま返す', () => {
    const a = { label: 'a' };
    const next = { label: 'b' };
    expect(inheritKey(a, next)).toBe(next);
    expect(itemKey(next)).toBe(itemKey(a));
  });
});
