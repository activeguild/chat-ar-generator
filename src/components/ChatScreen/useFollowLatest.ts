import { type RefObject, useCallback, useLayoutEffect, useRef } from 'react';

/** 一番下までの残りがこの幅以内なら「一番下を見ている」とみなし、一番下に張り付く */
export const NEAR_BOTTOM_PX = 80;

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

const prefersReducedMotion = () =>
  typeof window.matchMedia === 'function' && window.matchMedia(REDUCED_MOTION).matches;

const restOf = (el: HTMLElement) => el.scrollHeight - el.clientHeight - el.scrollTop;

// display: none（たたんだチャット）の要素は箱を持たない。高さ 0 だけでは、ウィンドウが低くて潰れたときと区別できない
const isHidden = (el: HTMLElement) => el.getClientRects().length === 0;

// 張り付いている間は会話の欄に data-pinned を付ける。呼び出し側の CSS は、欄がスクロールする幅でだけ、これで scroll anchoring を
// 止める（止めないと、項目が足されたときにブラウザが先に一番下へ動かし、なめらかに送れない）。
// 外れている間は、上の項目が伸びても見えている項目を保つために anchoring を使う
const markPinned = (el: HTMLElement, pinned: boolean) => {
  el.toggleAttribute('data-pinned', pinned);
};

/** 会話の欄に付ける props */
type ListProps<T> = {
  ref: RefObject<T | null>;
  onScroll: () => void;
  onScrollEnd: () => void;
};

/**
 * スクロールする会話の欄を、一番下に張り付かせる。開いたときは張り付いていて、
 * 上へスクロールして一番下から 80px より上になったら外れ、下へスクロールして 80px 以内に来たら張り付き直す。
 * 張り付いている間は、項目が足されたらなめらかに、それ以外で中身や欄の大きさが変わったら瞬時に一番下へ送る。
 * count は項目の数（会話の欄がまだ無いときは null）
 */
export function useFollowLatest<T extends HTMLElement>(count: number | null): ListProps<T> {
  const ref = useRef<T>(null);
  const shown = useRef<number | null>(null);
  const pinned = useRef(true);
  // 前に見た scrollTop。こちらから送った位置もここに入れ、上向きか下向きかを比べる
  const lastTop = useRef(0);
  // 項目が足されて、一番下へなめらかに送っている途中
  const animating = useRef(false);
  const observer = useRef<ResizeObserver | null>(null);

  const snap = useCallback((el: HTMLElement) => {
    if (animating.current) {
      // 途中で止めると送り先が古いままになるので、伸びた後の一番下へ送り直す
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    } else {
      el.scrollTop = el.scrollHeight;
      lastTop.current = el.scrollTop;
    }
  }, []);

  // こちらから送るスクロールはいつも下向き。上向きのスクロールは、操作の種類（ホイール・キー・スクロールバー・
  // フォーカスの移動・ページ内検索）によらずユーザーのものとみなす。欄が広がってブラウザが位置を上へ丸めた
  // ときは一番下にいるので外さず、外れているときに丸められて一番下に来ても、下へ動いていないので張り付き直さない
  const onScroll = useCallback(() => {
    const el = ref.current as T;
    const top = el.scrollTop;
    const rest = restOf(el);
    if (top < lastTop.current) {
      if (rest > NEAR_BOTTOM_PX) {
        pinned.current = false;
        markPinned(el, false);
        // ユーザーの操作が送りの始まりと重なると、ブラウザは送りをやめずに一番下まで続けることがある
        if (animating.current) el.scrollTo({ top, behavior: 'instant' });
      }
      animating.current = false;
    } else if (top > lastTop.current && rest <= NEAR_BOTTOM_PX) {
      pinned.current = true;
      markPinned(el, true);
    }
    if (rest <= 1) animating.current = false;
    lastTop.current = top;
  }, []);

  // 送りが止まった（送り先に着いた・ユーザーが途中で止めた）。scrollend の無いブラウザでは、onScroll の上向き・一番下で下ろす
  const onScrollEnd = useCallback(() => {
    animating.current = false;
  }, []);

  // 欄の大きさ（待ち表示・幅・ウィンドウ・たたみ）と、各項目の大きさ（遅れて描画されるカード・画像）の変化を受ける。
  // 項目は ChatScreen が描く li そのもので、中の部品の状態は見ていない（高さが変わったことだけを使う）
  const listed = count !== null;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!listed || el === null || typeof ResizeObserver === 'undefined') return;
    let hidden = isHidden(el);
    const watcher = new ResizeObserver(() => {
      const shownAgain = hidden && !isHidden(el);
      hidden = isHidden(el);
      if (shownAgain) {
        // たたんでいたチャットを開いたら、張り付きが外れていても一番下から出す
        pinned.current = true;
        markPinned(el, true);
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
    if (el === null || count === null) {
      // 会話の欄が消えたら、次に出たときは開いたときとして扱う
      shown.current = null;
      pinned.current = true;
      animating.current = false;
      return;
    }
    for (const item of Array.from(el.children).slice(shown.current ?? 0)) {
      observer.current?.observe(item);
    }
    const top = el.scrollTop;
    const before = shown.current === null ? undefined : el.children[shown.current - 1];
    if (before !== undefined && top !== lastTop.current) {
      // 位置が変わったのに scroll がまだ届いていない（ユーザーの操作と同じフレームで項目が足された・
      // 答えたカードが縮んで位置が丸められた）。前からあった最後の項目の下端で、足された項目を除いた残りを測る
      // onScroll と同じく、外すのは上へ動いたとき、張り付き直すのは下へ動いたときだけ
      // （下へは、こちらの送りが進んだだけのこともある。上へは、答えたカードが縮んで丸められただけのこともある）
      const rest = before.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom;
      if (top < lastTop.current && rest > NEAR_BOTTOM_PX) {
        pinned.current = false;
        markPinned(el, false);
        if (animating.current) el.scrollTo({ top, behavior: 'instant' });
        animating.current = false;
      } else if (top > lastTop.current && rest <= NEAR_BOTTOM_PX) {
        pinned.current = true;
        markPinned(el, true);
      }
      lastTop.current = top;
    }
    if (shown.current === null) {
      markPinned(el, true);
      snap(el);
    } else if (pinned.current) {
      // count が変わったときだけ動く。会話は後ろに足すだけで減らないので、ここは項目が足されたとき
      const reduced = prefersReducedMotion();
      // 欄に収まっていて動く先が無いときは scroll が起きず、送り終えたことを知れない
      animating.current = !reduced && restOf(el) > 1;
      el.scrollTo({ top: el.scrollHeight, behavior: reduced ? 'auto' : 'smooth' });
    }
    shown.current = count;
  }, [count, snap]);

  return { ref, onScroll, onScrollEnd };
}
