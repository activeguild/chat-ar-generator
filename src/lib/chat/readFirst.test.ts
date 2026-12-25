import { describe, expect, it } from 'vitest';
import type { Ar360Config, LpBlock } from '../ar360/config';
import { exampleConfig } from '../ar360/examples';
import { READ_COLOR_FIRST, READ_COUNTDOWN_FIRST, READ_FAILURE_FIRST, readFirst } from './readFirst';

const base = exampleConfig('aquarium');
const withLp = (lp: Partial<Ar360Config['lp']>): Ar360Config => ({
  ...base,
  lp: { ...base.lp, ...lp },
});
const blocks = (at: string): LpBlock[] => [
  { type: 'button', text: '始める' },
  { type: 'countdown', label: '開催まで', at, done: '開催中' },
];
const pale = { background: { type: 'solid', color: '#FFFFFF' }, textColor: '#FFE45C' } as const;

describe('readFirst（書き出しの結果を読む前の質問）', () => {
  it('設定が無い・読ませることが無いときは断らない', () => {
    expect(readFirst(null, null, false)).toBeNull();
    expect(readFirst(null, base, false)).toBeNull();
  });

  it('カウントダウンの日時を新しく決めた・変えたときは断り、変えていなければ断らない（lp-countdown.md の R8）', () => {
    const now = withLp({ blocks: blocks('2026-12-31T18:00') });
    expect(readFirst(null, now, false)).toBe(READ_COUNTDOWN_FIRST);
    expect(readFirst(withLp({ blocks: blocks('2025-12-31T18:00') }), now, false)).toBe(
      READ_COUNTDOWN_FIRST,
    );
    expect(readFirst(now, { ...now, title: '朝' }, false)).toBeNull();
  });

  it('読みにくい色なら色のことを、両方ならどちらも伝える（chat-lp-readable.md の R9）', () => {
    expect(readFirst(base, withLp(pale), false)).toBe(READ_COLOR_FIRST);
    const both = readFirst(base, withLp({ ...pale, blocks: blocks('2026-12-31T18:00') }), false);
    expect(both).toMatch(/^質問は出していません。/);
    expect(both).toContain('LP の色を直して');
    expect(both).toContain('カウントダウンの日時（年も）');
    expect(both?.match(/質問は出していません/g)).toHaveLength(1);
  });

  it('書き出しが失敗したままなら断り、読みにくい色も残っていれば両方を伝える（lp-step-icons.md の R8）', () => {
    expect(readFirst(null, null, true)).toBe(READ_FAILURE_FIRST);
    expect(READ_FAILURE_FIRST).toContain('ユーザーに聞かないと直せない誤り');
    expect(readFirst(base, base, true)).toBe(READ_FAILURE_FIRST);
    const both = readFirst(base, withLp(pale), true);
    expect(both).toContain('書き出せていないので');
    expect(both).toContain('LP の色を直して');
  });
});
