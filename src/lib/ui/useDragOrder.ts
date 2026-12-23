import { type DragEvent, useState } from 'react';

/**
 * 一覧の行をドラッグして並べ替える。一覧（ul・ol）に list、行（li）に row(番号) の props を渡す。
 * 落としたら move(元の番号, 先の番号) を呼ぶ
 */
export function useDragOrder(count: number, move: (from: number, to: number) => void) {
  // ドラッグ中の行の番号と、落とす先（その番号の行の前。行の数なら末尾）
  const [dragging, setDragging] = useState<number | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);

  const end = () => {
    setDragging(null);
    setDropAt(null);
  };
  const drop = () => {
    if (dragging !== null && dropAt !== null) {
      const to = dropAt > dragging ? dropAt - 1 : dropAt;
      if (to !== dragging) move(dragging, to);
    }
    end();
  };
  // 落とす先の線: その行の前なら上、最後の行のさらに後ろなら最後の行の下
  const dropMark = (i: number) => {
    if (dropAt === i) return 'before';
    if (dropAt === count && i === count - 1) return 'after';
    return undefined;
  };

  // 行と行のすき間で離しても落とせるよう、落とすのは行でなく一覧で受ける
  const list = {
    onDragOver: (e: DragEvent<HTMLElement>) => {
      if (dragging !== null) e.preventDefault();
    },
    onDrop: (e: DragEvent<HTMLElement>) => {
      e.preventDefault();
      drop();
    },
  };
  const row = (i: number) => ({
    'data-drop': dropMark(i),
    draggable: true,
    onDragStart: (e: DragEvent<HTMLElement>) => {
      e.dataTransfer.effectAllowed = 'move';
      // Firefox はデータを入れないとドラッグを始めない
      e.dataTransfer.setData('text/plain', String(i));
      setDragging(i);
    },
    onDragOver: (e: DragEvent<HTMLElement>) => {
      if (dragging === null) return;
      const box = e.currentTarget.getBoundingClientRect();
      setDropAt(e.clientY < box.top + box.height / 2 ? i : i + 1);
    },
    onDragEnd: end,
  });
  return { list, row };
}
