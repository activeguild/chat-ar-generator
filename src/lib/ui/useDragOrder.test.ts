import { act, renderHook } from '@testing-library/react';
import type { DragEvent } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useDragOrder } from './useDragOrder';

const box = { top: 100, height: 40 };
const event = (clientY = 0) => {
  const made = {
    clientY,
    preventDefault: vi.fn(),
    currentTarget: { getBoundingClientRect: () => box },
    dataTransfer: { effectAllowed: 'none', setData: vi.fn() },
  };
  return { made, sent: made as unknown as DragEvent<HTMLElement> };
};

function setup(count = 3) {
  const move = vi.fn();
  const { result } = renderHook(() => useDragOrder(count, move));
  const row = (i: number) => result.current.row(i);
  const list = () => result.current.list;
  return {
    move,
    row,
    list,
    marks: () => Array.from({ length: count }, (_, i) => row(i)['data-drop']),
    start: (i: number) => act(() => row(i).onDragStart(event().sent)),
    over: (i: number, y: number) => act(() => row(i).onDragOver(event(y).sent)),
    drop: () => act(() => list().onDrop(event().sent)),
    end: (i: number) => act(() => row(i).onDragEnd()),
  };
}

describe('useDragOrder（editor-object-order.md の R2）', () => {
  it('ドラッグを始めると、行の番号をデータに入れて「動かす」の操作にする', () => {
    const { row } = setup();
    const { made, sent } = event();
    act(() => row(1).onDragStart(sent));
    expect(row(1).draggable).toBe(true);
    expect(made.dataTransfer.effectAllowed).toBe('move');
    expect(made.dataTransfer.setData).toHaveBeenCalledWith('text/plain', '1');
  });

  it('行の上半分ならその前、ちょうど真ん中と下半分なら後ろに線を出す（最後の行の後ろだけ after）', () => {
    const { start, over, marks } = setup();
    start(0);
    over(2, 119);
    expect(marks()).toEqual([undefined, undefined, 'before']);
    over(2, 120);
    expect(marks()).toEqual([undefined, undefined, 'after']);
    over(1, 121);
    expect(marks()).toEqual([undefined, undefined, 'before']);
  });

  it('下へ・上へ動かした先の番号で知らせ、線を消す', () => {
    const { start, over, drop, marks, move } = setup();
    start(0);
    over(2, 130);
    drop();
    expect(move).toHaveBeenLastCalledWith(0, 2);
    expect(marks()).toEqual([undefined, undefined, undefined]);
    start(2);
    over(0, 110);
    drop();
    expect(move).toHaveBeenLastCalledWith(2, 0);
    expect(move).toHaveBeenCalledTimes(2);
  });

  it('同じ場所（自分の前と後ろ）に落としても知らせない', () => {
    const { start, over, drop, marks, move } = setup();
    start(1);
    over(1, 110);
    drop();
    start(1);
    over(1, 130);
    drop();
    expect(move).not.toHaveBeenCalled();
    expect(marks()).toEqual([undefined, undefined, undefined]);
  });

  it('ドラッグ中だけ落とせるようにする。やめた後・始める前・落とす先が決まる前は何もしない', () => {
    const { list, start, over, drop, end, marks, move } = setup();
    const idle = event(110);
    act(() => list().onDragOver(idle.sent));
    over(1, 110);
    expect(idle.made.preventDefault).not.toHaveBeenCalled();
    expect(marks()).toEqual([undefined, undefined, undefined]);
    drop();
    start(0);
    drop();
    start(0);
    const dragging = event(130);
    over(2, 130);
    act(() => list().onDragOver(dragging.sent));
    expect(dragging.made.preventDefault).toHaveBeenCalled();
    end(0);
    expect(marks()).toEqual([undefined, undefined, undefined]);
    over(2, 130);
    drop();
    expect(move).not.toHaveBeenCalled();
  });
});
