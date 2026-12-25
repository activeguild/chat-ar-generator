import { act, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SteadyFrame } from './SteadyFrame';

beforeEach(() => {
  vi.useFakeTimers();
  return () => vi.useRealTimers();
});

const frames = () => Array.from(document.querySelectorAll('iframe'));
const docs = () => frames().map((f) => f.getAttribute('srcdoc'));
const newest = () => screen.getByTitle('3D ビュー') as HTMLIFrameElement;
function post(
  data: unknown,
  source: Window | null = newest().contentWindow,
  origin = window.location.origin,
) {
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { data, source, origin }));
  });
}
const drawn = { source: 'ar360-editor', type: 'drawn' };

function setup(doc = 'A', replay: number | null = null) {
  const frameRef = createRef<HTMLIFrameElement>();
  const ui = (d: string, r: number | null) => (
    <SteadyFrame title="3D ビュー" doc={d} replay={r} frameRef={frameRef} />
  );
  const { rerender, unmount } = render(ui(doc, replay));
  return { frameRef, unmount, show: (d: string, r: number | null = null) => rerender(ui(d, r)) };
}

describe('SteadyFrame', () => {
  it('開いたときは、そのページだけを出す', () => {
    const { frameRef } = setup();
    expect(docs()).toEqual(['A']);
    expect(frameRef.current).toBe(newest());
  });

  it('中身が変わったら、新しいページが描き終えるまで前のページを上に残し、触れないようにする', () => {
    const { frameRef, show } = setup();
    const before = newest();
    post(drawn);
    show('B');
    expect(docs()).toEqual(['A', 'B']);
    // 読み込み直させないよう、前のページの要素はそのまま使う
    expect(frames()[0]).toBe(before);
    expect(before).toHaveAttribute('inert');
    expect(before).toHaveAttribute('aria-hidden', 'true');
    expect(before).not.toHaveAttribute('title');
    expect(before.className).toMatch(/stale/);
    expect(newest()).not.toHaveAttribute('inert');
    expect(newest()).not.toHaveAttribute('aria-hidden');
    // 前のページを押した操作は、まだ見えていない新しいページにも届かせない
    expect(newest()).toHaveClass('frame waiting', { exact: true });
    // やりとりの相手は新しいページ
    expect(frameRef.current).toBe(newest());

    const next = newest();
    post(drawn);
    expect(docs()).toEqual(['B']);
    expect(newest()).toBe(next);
    expect(frameRef.current).toBe(next);
    expect(next).toHaveClass('frame', { exact: true });
  });

  it('描き終える前に続けて変わったら、途中のページを捨て、最後に描き終えたページを残す', () => {
    const { show } = setup();
    post(drawn);
    show('B');
    const dropped = newest().contentWindow;
    show('C');
    expect(docs()).toEqual(['A', 'C']);
    // 捨てたページの知らせが後から届いても、入れ替えない
    post(drawn, dropped);
    expect(docs()).toEqual(['A', 'C']);
    post(drawn);
    expect(docs()).toEqual(['C']);
  });

  it('前と同じ中身に戻ったときも、新しいページを描き終えてから替える', () => {
    const { show } = setup();
    post(drawn);
    show('B');
    show('A');
    expect(docs()).toEqual(['A', 'A']);
    post(drawn);
    expect(docs()).toEqual(['A']);
  });

  it('一度も描き終えていないページは残さない', () => {
    const { show } = setup();
    show('B');
    expect(docs()).toEqual(['B']);
  });

  it('5 秒たっても描き終えなければ新しいページを出す。時間は、最後に変わったときから数える', () => {
    const { show } = setup();
    post(drawn);
    show('B');
    act(() => vi.advanceTimersByTime(4000));
    show('C');
    act(() => vi.advanceTimersByTime(4999));
    expect(docs()).toEqual(['A', 'C']);
    act(() => vi.advanceTimersByTime(1));
    expect(docs()).toEqual(['C']);
    // 出したページは、次に変わったときに残す
    show('D');
    expect(docs()).toEqual(['C', 'D']);
  });

  it('描き終えた知らせのほか・別の窓・別のオリジンのメッセージでは入れ替えない', () => {
    const { show } = setup();
    post(drawn);
    show('B');
    post({ source: 'ar360-editor', type: 'ready' });
    post(null);
    post(drawn, window);
    post(drawn, null);
    post(drawn, newest().contentWindow, 'https://evil.example');
    expect(docs()).toEqual(['A', 'B']);
  });

  it('頭から流すページは、前のページで隠さずにすぐ開き直す。同じ中身でも、押すたびに開き直す', () => {
    const { show } = setup();
    post(drawn);
    const before = newest();
    show('P', 1);
    // 重なりは並びの順（後ろに置いた新しいページが上）
    expect(frames()).toEqual([before, newest()]);
    expect(before).toHaveClass('frame', { exact: true });
    expect(newest()).toHaveClass('frame', { exact: true });
    expect(newest().parentElement).not.toHaveAttribute('data-waiting');
    const first = newest();
    show('P', 2);
    expect(newest()).not.toBe(first);
    expect(newest().getAttribute('srcdoc')).toBe('P');
    expect(first).not.toBeInTheDocument();
    // 流し終えて直したときは、流したページを残す
    post(drawn);
    expect(docs()).toEqual(['P']);
    show('B');
    expect(docs()).toEqual(['P', 'B']);
  });

  it('頭から流すページが描き終える前に直したら、その前に描き終えていたページを上に出す', () => {
    const { show } = setup();
    post(drawn);
    const before = newest();
    show('P', 1);
    show('B');
    expect(docs()).toEqual(['A', 'B']);
    expect(frames()[0]).toBe(before);
    expect(before).toHaveClass('frame stale', { exact: true });
    post(drawn);
    expect(docs()).toEqual(['B']);
  });

  it('待っている間だけ、入れ物に印を付ける', () => {
    const { show } = setup();
    post(drawn);
    const view = newest().parentElement;
    expect(view).not.toHaveAttribute('data-waiting');
    show('B');
    expect(view).toHaveAttribute('data-waiting');
    post(drawn);
    expect(view).not.toHaveAttribute('data-waiting');
  });

  it('待っている間に消えたら、待つのをやめる', () => {
    const { show, unmount } = setup();
    post(drawn);
    expect(vi.getTimerCount()).toBe(0);
    show('B');
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
