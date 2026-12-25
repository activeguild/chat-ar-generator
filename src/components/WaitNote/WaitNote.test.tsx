import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TURN_TIMEOUT_MS } from '../../lib/chat/agent';
import { WAIT_NOTE_DELAY_MS, WaitNote } from './WaitNote';

const NOTE =
  '長いときは 2 分ほどかかります。ほかのタブを見ていても大丈夫です。終わったら、タブの題名でお知らせします';

describe('WaitNote（chat-wait-note.md）', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('10 秒たつまでは何も出さず、たったら目安と、離れていてよいことを出す（R1）', () => {
    expect(WAIT_NOTE_DELAY_MS).toBe(10_000);
    const { container } = render(<WaitNote />);
    act(() => vi.advanceTimersByTime(9_999));
    expect(container).toBeEmptyDOMElement();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByText(NOTE)).toBeInTheDocument();
  });

  it('10 秒より前に消えたら、待つのをやめる（R2）', () => {
    const { unmount } = render(<WaitNote />);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('文の「2 分」は、サーバーが 1 回の処理を打ち切る時間と同じ（R3。上限を変えたら文も直す）', () => {
    expect(TURN_TIMEOUT_MS).toBe(2 * 60_000);
  });
});
