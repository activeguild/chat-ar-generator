import { type RefObject, type UIEvent, useCallback, useLayoutEffect, useRef } from 'react';

/** 一番下までの残りがこの幅以内なら「一番下を見ている」とみなし、新しい項目に追従する */
export const NEAR_BOTTOM_PX = 80;

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

const distanceFromBottom = (el: HTMLElement) => el.scrollHeight - el.clientHeight - el.scrollTop;

const prefersReducedMotion = () =>
  typeof window.matchMedia === 'function' && window.matchMedia(REDUCED_MOTION).matches;

/**
 * スクロールする会話の欄を、開いたときは一番下に置き、一番下付近を見ている間は足された項目に追従させる。
 * count は項目の数（会話の欄がまだ無いときは null）。返す ref と onScroll を会話の欄に付ける
 */
export function useFollowLatest<T extends HTMLElement>(
  count: number | null,
): { ref: RefObject<T | null>; onScroll: (event: UIEvent<T>) => void } {
  const ref = useRef<T>(null);
  const shown = useRef<number | null>(null);
  const following = useRef(true);
  const lastTop = useRef(0);

  const onScroll = useCallback((event: UIEvent<T>) => {
    const el = event.currentTarget;
    const top = el.scrollTop;
    // 下へ送る途中のスクロールは一番下に届く前にも起きるので、上へ戻したときだけ追従をやめる
    if (distanceFromBottom(el) <= NEAR_BOTTOM_PX) following.current = true;
    else if (top < lastTop.current) following.current = false;
    lastTop.current = top;
  }, []);

  // 描画の前に位置を決める（開いた直後に一番上が一瞬見えないように）
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null || count === null) return;
    if (shown.current === null) {
      el.scrollTop = el.scrollHeight;
      lastTop.current = el.scrollTop;
    } else if (count > shown.current && following.current) {
      el.scrollTo({ top: el.scrollHeight, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    }
    shown.current = count;
  }, [count]);

  return { ref, onScroll };
}
