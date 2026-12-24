import { describe, expect, it } from 'vitest';
import type { Lp, LpBlock } from './config';
import { countdownNotice, initialCountdownAt } from './countdown';
import { exampleConfig } from './examples';

const lpWith = (...ats: string[]): Lp => ({
  ...exampleConfig('aquarium').lp,
  blocks: [
    { type: 'button', text: '始める' },
    ...ats.map((at): LpBlock => ({ type: 'countdown', label: '開催まで', at, done: '開催中' })),
  ],
});
// 日本時間の 2026-12-25 1:00
const now = Date.parse('2026-12-24T16:00:00Z');

describe('initialCountdownAt（lp-countdown.md の R5）', () => {
  it('日本時間で数えた 1 週間後の 10:00', () => {
    expect(initialCountdownAt(now)).toBe('2027-01-01T10:00');
    // 日本では日付が変わる直前
    expect(initialCountdownAt(Date.parse('2026-12-24T14:59:59Z'))).toBe('2026-12-31T10:00');
  });
});

describe('countdownNotice（lp-countdown.md の R7）', () => {
  it('新しく決めた日時と、いまの日時・残りを伝える', () => {
    expect(countdownNotice(null, lpWith('2026-12-31T18:00'), now)).toBe(
      'カウントダウン「開催まで」の日時は 2026年12月31日 18:00（日本時間）で、いま（2026年12月25日 01:00）から見ると、あと 6 日と 17 時間です。年・日付・時刻がユーザーの話と合っているかを確かめ、違っていれば直してもう一度書き出してください。',
    );
  });

  it('過ぎていれば、過ぎた後の文だけが出ることを伝える（ちょうどは過ぎた扱い）', () => {
    const past = 'もう過ぎています。LP には残りが出ず、過ぎた後の文（done）だけが出ます';
    expect(countdownNotice(null, lpWith('2025-12-31T18:00'), now)).toContain(past);
    expect(countdownNotice(null, lpWith('2026-12-25T01:00'), now)).toContain(past);
    expect(countdownNotice(null, lpWith('2026-12-25T01:01'), now)).toContain('あと 0 日と 0 時間');
  });

  it('変えていない日時・無いときは何も言わず、変えた日時だけを言う', () => {
    const one = lpWith('2026-12-31T18:00');
    expect(countdownNotice(one, one, now)).toBe('');
    expect(countdownNotice(null, lpWith(), now)).toBe('');
    const text = countdownNotice(one, lpWith('2026-12-31T18:00', '2027-01-05T17:00'), now);
    expect(text.match(/カウントダウン「/g)).toHaveLength(1);
    expect(text).toContain('2027年1月5日 17:00');
  });

  it('2 つのカウントダウンの日時を入れ替えたら、どちらも言う', () => {
    const pair = (start: string, end: string): Lp => ({
      ...lpWith(),
      blocks: [
        { type: 'countdown', label: '開催まで', at: start, done: '開催中' },
        { type: 'countdown', label: '終了まで', at: end, done: '終了' },
      ],
    });
    const [a, b] = ['2026-12-31T18:00', '2027-01-05T17:00'] as const;
    const text = countdownNotice(pair(a, b), pair(b, a), now);
    expect(text).toContain('「開催まで」の日時は 2027年1月5日 17:00');
    expect(text).toContain('「終了まで」の日時は 2026年12月31日 18:00');
  });
});
