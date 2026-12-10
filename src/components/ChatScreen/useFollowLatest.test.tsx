import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubMatchMedia } from '../../../test/matchMedia';
import { stubScrollBox } from '../../../test/scrollBox';
import { NEAR_BOTTOM_PX, useFollowLatest } from './useFollowLatest';

let scroll: ReturnType<typeof stubScrollBox>;
let box: ReturnType<typeof stubScrollBox>['box'];
let scrollTo: ReturnType<typeof stubScrollBox>['scrollTo'];

beforeEach(() => {
  scroll = stubScrollBox({ scrollHeight: 1000, clientHeight: 300 });
  ({ box, scrollTo } = scroll);
  stubMatchMedia(false);
});

afterEach(() => scroll.restore());

function List({ count }: { count: number | null }) {
  const { ref, onScroll } = useFollowLatest<HTMLOListElement>(count);
  if (count === null) return <p>読み込み中</p>;
  return (
    <ol ref={ref} onScroll={onScroll} aria-label="会話">
      {Array.from({ length: count }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: テスト用の並びの変わらない項目
        <li key={i}>{i}</li>
      ))}
    </ol>
  );
}

/** ユーザーのスクロールを起こす（位置を変えてから scroll を送る） */
function userScrollTo(top: number) {
  box.scrollTop = top;
  fireEvent.scroll(screen.getByRole('list', { name: '会話' }));
}

describe('useFollowLatest', () => {
  it('開いたときは、アニメーションせずに一番下を出す', () => {
    render(<List count={30} />);
    expect(box.scrollTop).toBe(1000);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('読み込み中（会話の欄が無い）の間は何もせず、出たときに一番下を出す', () => {
    const { rerender } = render(<List count={null} />);
    expect(box.scrollTop).toBe(0);
    rerender(<List count={2} />);
    expect(box.scrollTop).toBe(1000);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('一番下を見ているときに項目が足されたら、一番下までなめらかに送る', () => {
    const { rerender } = render(<List count={2} />);
    userScrollTo(700);
    box.scrollHeight = 1200;
    rerender(<List count={3} />);
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 1200, behavior: 'smooth' });
  });

  it(`一番下から ${NEAR_BOTTOM_PX}px 以内なら追従し、それより上なら動かさない`, () => {
    const { rerender } = render(<List count={2} />);
    // 一番下までの残り = 1000 - 300 - 620 = 80（ちょうど）
    userScrollTo(620);
    rerender(<List count={3} />);
    expect(scrollTo).toHaveBeenCalledTimes(1);

    // 残り 81（上を読んでいる）
    userScrollTo(619);
    rerender(<List count={4} />);
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it('上を読んでいる間は追従せず、一番下付近へ戻ったらまた追従する', () => {
    const { rerender } = render(<List count={2} />);
    userScrollTo(200);
    rerender(<List count={3} />);
    expect(scrollTo).not.toHaveBeenCalled();
    // 下へ向かっていても、一番下付近に届くまでは追従しない
    userScrollTo(500);
    rerender(<List count={4} />);
    expect(scrollTo).not.toHaveBeenCalled();
    userScrollTo(650);
    rerender(<List count={5} />);
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it('なめらかに送っている途中（一番下に届く前）に次の項目が足されても追従する', () => {
    const { rerender } = render(<List count={2} />);
    box.scrollHeight = 1500;
    rerender(<List count={3} />);
    expect(scrollTo).toHaveBeenCalledTimes(1);
    // 送っている途中のスクロール（下向き。残り 1500 - 300 - 1100 = 100）
    userScrollTo(1100);
    box.scrollHeight = 1800;
    rerender(<List count={4} />);
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 1800, behavior: 'smooth' });
  });

  it('項目数が変わらない更新ではスクロールしない', () => {
    const { rerender } = render(<List count={2} />);
    rerender(<List count={2} />);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('動きを減らす設定のときは、なめらかにせず送る', () => {
    const media = stubMatchMedia(true);
    const { rerender } = render(<List count={2} />);
    rerender(<List count={3} />);
    expect(media.matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)');
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 1000, behavior: 'auto' });
  });

  it('matchMedia の無い環境では、なめらかに送る', () => {
    vi.stubGlobal('matchMedia', undefined);
    const { rerender } = render(<List count={2} />);
    rerender(<List count={3} />);
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 1000, behavior: 'smooth' });
  });
});
