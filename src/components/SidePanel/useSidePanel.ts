import { useEffect, useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ignoreHeldKey } from '../../lib/ui/heldKey';

/**
 * 横の欄のどれを開いているかと、フォーカスの行き来。
 * closeOnEscape が false の間（上に編集画面を重ねている間）は、Esc で閉じない
 */
export function useSidePanel<Name extends string>(closeOnEscape: boolean) {
  const id = useId();
  const [open, setOpen] = useState<Name | null>(null);
  const panelRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const triggers = useRef(new Map<Name, HTMLButtonElement | null>());

  const close = (name: Name) => {
    const focused = document.activeElement;
    // チャットに書いている途中で閉じたときは、フォーカスを奪わない
    // 欄はいつも描画しているので、閉じるときには必ずある
    const panel = panelRef.current as HTMLElement;
    const lost = focused === document.body || panel.contains(focused);
    flushSync(() => setOpen(null));
    if (!lost) return;
    ignoreHeldKey();
    triggers.current.get(name)?.focus();
  };

  // close は毎回新しいので、依存に入れずに最新のものを呼ぶ
  const latestClose = useRef(close);
  useEffect(() => {
    latestClose.current = close;
  });
  useEffect(() => {
    if (open === null || !closeOnEscape) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // 日本語の変換を取り消す Esc では閉じない（Safari は isComposing が付かず keyCode だけが 229 になることがある）
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === 'Escape') latestClose.current(open);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, closeOnEscape]);

  return {
    open,
    /** 押したのではないときの、開く・閉じる（null）。フォーカスは動かさない */
    show: setOpen,
    /** 欄を開くボタンに付ける属性 */
    trigger: (name: Name) => ({
      ref: (button: HTMLButtonElement | null) => {
        triggers.current.set(name, button);
      },
      'aria-expanded': open === name,
      'aria-controls': id,
      onClick: () => {
        if (open === name) return close(name);
        flushSync(() => setOpen(name));
        ignoreHeldKey();
        closeRef.current?.focus();
      },
    }),
    /** SidePanel に渡すもの */
    panel: {
      id,
      open,
      panelRef,
      closeRef,
      // 「閉じる」は、開いている間だけ押せる
      onClose: () => close(open as Name),
    },
  };
}
