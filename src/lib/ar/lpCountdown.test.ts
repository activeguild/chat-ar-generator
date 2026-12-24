import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { countdownParts, startLpCountdown } from '../../../runtime/lp-countdown.js';
import { type LpBlock, parseAr360Config } from '../ar360/config';
import { exampleConfig } from '../ar360/examples';
import { renderAr360Page } from '../ar360/page';

const AT = Date.parse('2026-12-31T18:00:00+09:00');
const SECOND = 1000;
const DAY = 86_400 * SECOND;

function show(at = '2026-12-31T18:00', { label = '開催まで', extra = [] as LpBlock[] } = {}) {
  const base = exampleConfig('aquarium');
  const blocks = [
    { type: 'countdown', label, at, done: '<b>開催中です！</b>' } as const,
    ...extra,
    { type: 'button', text: '始める' } as const,
  ];
  const html = renderAr360Page({ ...base, lp: { ...base.lp, blocks } });
  const intro = new DOMParser().parseFromString(html, 'text/html').querySelector('.intro');
  document.body.replaceChildren(intro as Element);
  // 動き出すまでは CSS で隠す目印が無い
  expect(part().dataset.ready).toBeUndefined();
  startLpCountdown();
}
const part = () => document.querySelector('.lp-countdown') as HTMLElement;
const time = () => part().querySelector('[role="timer"]')?.textContent;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('LP のカウントダウン（lp-countdown.md）', () => {
  it('見出しの下に残りを出し、1 秒ごとに減らす（R2）', () => {
    vi.setSystemTime(AT - (6 * DAY + ((9 * 60 + 12) * 60 + 5) * SECOND));
    show();
    expect(part().textContent).toBe('開催まで6日09時間12分05秒');
    vi.advanceTimersByTime(SECOND);
    expect(time()).toBe('6日09時間12分04秒');
  });

  it('1 日ちょうどと、その 1 秒後', () => {
    vi.setSystemTime(AT - DAY);
    show();
    expect(time()).toBe('1日00時間00分00秒');
    vi.advanceTimersByTime(SECOND);
    expect(time()).toBe('0日23時間59分59秒');
  });

  it('秒の途中で開いても、日時ちょうどに過ぎた後の文だけにする。文は文字のまま出す（R3・R4）', () => {
    vi.setSystemTime(AT - 1500);
    show();
    expect(time()).toBe('0日00時間00分02秒');
    vi.advanceTimersByTime(500);
    expect(time()).toBe('0日00時間00分01秒');
    vi.advanceTimersByTime(999);
    expect(time()).toBe('0日00時間00分01秒');
    vi.advanceTimersByTime(1);
    expect(part().textContent).toBe('<b>開催中です！</b>');
    expect(part().children).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('過ぎてから開いたら、はじめから過ぎた後の文を出す（R3）', () => {
    vi.setSystemTime(AT + 400 * DAY);
    show();
    expect(part().textContent).toBe('<b>開催中です！</b>');
  });

  it('端末が眠ってタイマーが遅れても、いまの時刻から数え直す', () => {
    vi.setSystemTime(AT - 10 * DAY);
    show();
    vi.setSystemTime(AT - 3 * DAY);
    vi.advanceTimersByTime(SECOND);
    expect(time()).toBe('2日23時間59分59秒');
  });

  it('編集画面で日時を消した途中は、枠だけを出して動かさない', () => {
    show('');
    expect(part().textContent).toBe('開催まで-日-時間-分-秒');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('置いた順に出し、見出しも文字のまま出す（R1・R4）', () => {
    vi.setSystemTime(AT - DAY);
    show(undefined, { label: '<b>開催</b>' });
    expect(part().querySelector('p')?.textContent).toBe('<b>開催</b>');
    expect(part().nextElementSibling?.id).toBe('go');
    expect(part().dataset.ready).toBe('');
  });

  it('2 つ置いたら、それぞれの日時で替わる', () => {
    vi.setSystemTime(AT - SECOND);
    show(undefined, {
      extra: [{ type: 'countdown', label: '終了まで', at: '2026-12-31T18:01', done: '終了' }],
    });
    vi.advanceTimersByTime(2 * SECOND);
    expect([...document.querySelectorAll('.lp-countdown')].map((el) => el.textContent)).toEqual([
      '<b>開催中です！</b>',
      '終了まで0日00時間00分59秒',
    ]);
  });

  it('日が 4 桁でも、そのまま出す', () => {
    expect(countdownParts(1234 * 86_400)).toEqual(['1234', '00', '00', '00']);
  });
});

describe('カウントダウンの設定（R1）', () => {
  const parse = (block: object) => {
    const base = exampleConfig('aquarium');
    const blocks = [
      { type: 'button', text: '始める' },
      { type: 'countdown', ...block },
    ];
    const result = parseAr360Config({ ...base, lp: { ...base.lp, blocks } });
    return result.ok ? [] : result.errors;
  };
  const valid = { label: '開催まで', at: '2026-12-31T18:00', done: '開催中です' };

  it('上限までの文字と、実在する日時を通す', () => {
    expect(parse(valid)).toEqual([]);
    expect(parse({ ...valid, label: 'あ'.repeat(20), done: 'い'.repeat(40) })).toEqual([]);
    expect(parse({ ...valid, at: '2028-02-29T10:00' })).toEqual([]);
  });

  it.each<[object, string]>([
    [{ label: '' }, 'label: 1 文字以上にしてください'],
    [{ label: 'あ'.repeat(21) }, 'label: 20 文字以下にしてください'],
    [{ done: '' }, 'done: 1 文字以上にしてください'],
    [{ done: 'あ'.repeat(41) }, 'done: 40 文字以下にしてください'],
    ...['2026-02-29T10:00', '2026-12-31', '2026-12-31T24:00', '2026-13-01T10:00', ''].map(
      (at): [object, string] => [
        { at },
        'at: 日時を入れてください（日本時間の 2026-12-31T18:00 の形で、実在する日時）',
      ],
    ),
  ])('%j は断る', (patch, error) => {
    expect(parse({ ...valid, ...patch })).toEqual([`lp.blocks.1.${error}`]);
  });
});
