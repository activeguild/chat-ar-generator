import { type RefObject, useLayoutEffect, useRef } from 'react';

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

const prefersReducedMotion = () =>
  typeof window.matchMedia === 'function' && window.matchMedia(REDUCED_MOTION).matches;

// display: none（たたんだチャット）の要素は箱を持たない。高さ 0 だけでは、ウィンドウが低くて潰れたときと区別できない
const isHidden = (el: HTMLElement) => el.getClientRects().length === 0;

/** 会話の欄の index 番目の項目の先頭が、欄の上端に来る scrollTop。項目が無ければ null */
function headOf(el: HTMLElement, index: number): number | null {
  const item = el.children[index];
  if (item === undefined) return null;
  return el.scrollTop + item.getBoundingClientRect().top - el.getBoundingClientRect().top;
}

/** 開いたとき: 最後の項目の先頭を、アニメーションせずに出す。送り先が一番下より下なら、ブラウザが一番下に丸める */
function showLast(el: HTMLElement) {
  const top = headOf(el, el.children.length - 1);
  if (top !== null) el.scrollTop = top;
}

/**
 * スクロールする会話の欄で、新しい発言の先頭を 1 回だけ見せる（一番下には張り付かない）。
 * 開いたとき・たたんだチャットを開いたときは、最後の項目の先頭を瞬時に出す。
 * 項目が足されたら、足された最初の AI 側の項目（すべて自分の発言ならその最初）の先頭へなめらかに送る。
 * その後に中身や欄の大きさが変わっても、こちらからは動かさない。
 * mine は各項目が自分の発言か（会話の欄がまだ無いときは null）
 */
export function useRevealLatest<T extends HTMLElement>(
  mine: readonly boolean[] | null,
): RefObject<T | null> {
  const ref = useRef<T>(null);
  const shown = useRef<number | null>(null);

  const listed = mine !== null;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!listed || el === null || typeof ResizeObserver === 'undefined') return;
    let hidden = isHidden(el);
    const watcher = new ResizeObserver(() => {
      const shownAgain = hidden && !isHidden(el);
      hidden = isHidden(el);
      if (shownAgain) showLast(el);
    });
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [listed]);

  // 描画の前に位置を決める（開いた直後に一番上が一瞬見えないように）
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null || mine === null) {
      // 会話の欄が消えたら、次に出たときは開いたときとして扱う
      shown.current = null;
      return;
    }
    const before = shown.current;
    if (before === mine.length) return;
    shown.current = mine.length;
    // 会話は後ろに足すだけで減らない。減ったのは別の会話に変わったときなので、開いたときとして扱う
    if (before === null || mine.length < before) {
      showLast(el);
      return;
    }
    const reply = mine.findIndex((isMine, index) => index >= before && !isMine);
    const top = headOf(el, reply === -1 ? before : reply) as number;
    // なめらかに送っている途中でも、新しい送り先で置き換わる
    el.scrollTo({ top, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }, [mine]);

  return ref;
}
