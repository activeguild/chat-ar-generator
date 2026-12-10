import { type RefObject, useCallback, useLayoutEffect, useRef } from 'react';

/** 一番下までの残りがこの幅以内なら「一番下を見ている」とみなし、一番下に張り付く */
export const NEAR_BOTTOM_PX = 80;

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

const prefersReducedMotion = () =>
  typeof window.matchMedia === 'function' && window.matchMedia(REDUCED_MOTION).matches;

const restOf = (el: HTMLElement) => el.scrollHeight - el.clientHeight - el.scrollTop;

/** 会話の欄に付ける props。ref とスクロール・ユーザーの操作の受け口 */
type ListProps<T> = {
  ref: RefObject<T | null>;
  onScroll: () => void;
  onWheel: () => void;
  onTouchMove: () => void;
  onKeyDown: () => void;
  onPointerDown: () => void;
};

/**
 * スクロールする会話の欄を、一番下に張り付かせる。開いたときは張り付いていて、
 * ユーザーが自分で一番下から 80px より上へ戻したら外れ、80px 以内に戻ったら張り付き直す。
 * 張り付いている間は、項目が足されたらなめらかに、それ以外で中身や欄の大きさが変わったら瞬時に一番下へ送る。
 * count は項目の数（会話の欄がまだ無いときは null）
 */
export function useFollowLatest<T extends HTMLElement>(count: number | null): ListProps<T> {
  const ref = useRef<T>(null);
  const shown = useRef<number | null>(null);
  const pinned = useRef(true);
  // 直前のスクロールがユーザーの操作によるものか。こちらから送るときに下ろす
  const byUser = useRef(false);
  // 項目が足されて、一番下へなめらかに送っている途中
  const animating = useRef(false);
  const observer = useRef<ResizeObserver | null>(null);

  const snap = useCallback((el: HTMLElement) => {
    byUser.current = false;
    if (animating.current) {
      // 途中で止めると送り先が古いままになるので、伸びた後の一番下へ送り直す
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    } else {
      el.scrollTop = el.scrollHeight;
    }
  }, []);

  const onUserInput = useCallback(() => {
    byUser.current = true;
    // ユーザーが動かすとブラウザはなめらかな送りをやめる
    animating.current = false;
  }, []);

  const onScroll = useCallback(() => {
    const el = ref.current as T;
    const rest = restOf(el);
    if (animating.current && rest <= 1) animating.current = false;
    // 送っている途中・ブラウザが位置を丸めた・たたんで位置が戻った、といった操作によらないスクロールでは変えない
    if (byUser.current) pinned.current = rest <= NEAR_BOTTOM_PX;
  }, []);

  // 欄の大きさ（待ち表示・幅・ウィンドウ・たたみ）と、各項目の大きさ（遅れて描画されるカード・画像）の変化を受ける。
  // 項目は ChatScreen が描く li そのもので、中の部品の状態は見ていない（高さが変わったことだけを使う）
  const listed = count !== null;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!listed || el === null || typeof ResizeObserver === 'undefined') return;
    let height = el.clientHeight;
    const watcher = new ResizeObserver(() => {
      const shownAgain = height === 0 && el.clientHeight > 0;
      height = el.clientHeight;
      if (shownAgain) {
        // たたんでいたチャットを開いたら、張り付きが外れていても一番下から出す
        pinned.current = true;
        animating.current = false;
      }
      if (pinned.current) snap(el);
    });
    watcher.observe(el);
    observer.current = watcher;
    return () => {
      watcher.disconnect();
      observer.current = null;
    };
  }, [listed, snap]);

  // 描画の前に位置を決める（開いた直後に一番上が一瞬見えないように）
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null || count === null) return;
    for (const item of Array.from(el.children).slice(shown.current ?? 0)) {
      observer.current?.observe(item);
    }
    if (shown.current === null) {
      snap(el);
    } else if (pinned.current) {
      // count が変わったときだけ動く。会話は後ろに足すだけで減らないので、ここは項目が足されたとき
      byUser.current = false;
      const reduced = prefersReducedMotion();
      animating.current = !reduced;
      el.scrollTo({ top: el.scrollHeight, behavior: reduced ? 'auto' : 'smooth' });
    }
    shown.current = count;
  }, [count, snap]);

  return {
    ref,
    onScroll,
    onWheel: onUserInput,
    onTouchMove: onUserInput,
    onKeyDown: onUserInput,
    onPointerDown: onUserInput,
  };
}
