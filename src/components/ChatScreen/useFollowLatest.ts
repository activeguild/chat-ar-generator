import {
  type RefObject,
  type UIEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
} from 'react';

/** 一番下までの残りがこの幅以内なら「一番下を見ている」とみなし、新しい項目に追従する */
export const NEAR_BOTTOM_PX = 80;

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

const prefersReducedMotion = () =>
  typeof window.matchMedia === 'function' && window.matchMedia(REDUCED_MOTION).matches;

const bottomOf = (el: HTMLElement) => el.scrollHeight - el.clientHeight;

type FollowLatest<T> = {
  ref: RefObject<T | null>;
  onScroll: (event: UIEvent<T>) => void;
  /** 項目が増えうる更新の直前に呼ぶ。今の位置（操作中なら操作を始めた時点の位置）で、足された項目に追従するかを決める */
  snapshot: () => void;
  /** 自分の操作を始めたときに呼ぶ。release まで、追従するかをこの時点の位置で決める（その間に自分で上へ戻したら追従しない） */
  hold: () => void;
  release: () => void;
};

/**
 * スクロールする会話の欄を、開いたときは一番下に置き、一番下付近を見ている間は足された項目に追従させる。
 * count は項目の数（会話の欄がまだ無いときは null）。ref と onScroll を会話の欄に付ける
 */
export function useFollowLatest<T extends HTMLElement>(count: number | null): FollowLatest<T> {
  const ref = useRef<T>(null);
  const shown = useRef<number | null>(null);
  // 開いた後、ユーザーが上へスクロールするか項目が足されるまでの間
  const opening = useRef(false);
  // なめらかに送っている途中の送り先（scrollTop）
  const target = useRef<number | null>(null);
  const lastTop = useRef(0);
  const held = useRef<boolean | null>(null);
  const follow = useRef(true);

  const toBottom = useCallback((el: HTMLElement) => {
    el.scrollTop = el.scrollHeight;
    lastTop.current = el.scrollTop;
  }, []);

  // 会話の欄が出る前（作った直後の開始）は、出たときに一番下を出すので、一番下にいる扱い
  const nearBottom = useCallback(() => {
    const el = ref.current;
    if (el === null) return true;
    const top = Math.max(el.scrollTop, target.current ?? 0);
    return bottomOf(el) - top <= NEAR_BOTTOM_PX;
  }, []);

  const snapshot = useCallback(() => {
    follow.current = held.current ?? nearBottom();
  }, [nearBottom]);
  const hold = useCallback(() => {
    held.current = nearBottom();
  }, [nearBottom]);
  const release = useCallback(() => {
    held.current = null;
  }, []);

  const onScroll = useCallback((event: UIEvent<T>) => {
    const el = event.currentTarget;
    const top = el.scrollTop;
    const up = top < lastTop.current;
    // 送っている途中に上へ戻されたら、ブラウザは送るのをやめている。
    // 会話の欄が広がって（「考えています…」が消える など）送り先まで届かなくなったら、届く一番下で着いたとみなす
    if (target.current !== null && (up || top >= Math.min(target.current, bottomOf(el)) - 1)) {
      target.current = null;
    }
    // 中身が縮んで scrollTop が戻されただけ（一番下のまま）なら、開いた直後を続ける
    if (up && bottomOf(el) - top > NEAR_BOTTOM_PX) {
      opening.current = false;
      // 返答を待っている間に自分で上へ戻して読んでいたら、操作を始めた時点の判定より優先する
      if (held.current !== null) held.current = false;
    }
    lastTop.current = top;
  }, []);

  // 描画の前に位置を決める（開いた直後に一番上が一瞬見えないように）
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null || count === null) return;
    if (shown.current === null) {
      toBottom(el);
      opening.current = true;
    } else {
      // count が変わったときだけ動く。会話は後ろに足すだけで減らないので、ここは項目が足されたとき
      opening.current = false;
      if (follow.current) {
        const reduced = prefersReducedMotion();
        target.current = reduced ? null : bottomOf(el);
        el.scrollTo({ top: el.scrollHeight, behavior: reduced ? 'auto' : 'smooth' });
      }
    }
    shown.current = count;
  }, [count, toBottom]);

  // 開いた直後に画面の組み立て（保存した幅に戻る など）で大きさが変わったとき、
  // たたんでいたチャットを開いたとき（隠れている間は高さが 0）に、一番下に置き直す。
  // 外枠が変わらずに中身だけが伸びる（画像・カードの描画が遅れる）こともあるので、開いたときにある項目も見る。
  // 後から足された項目は見ない（足されたら開いた直後ではなくなる）
  const listed = count !== null;
  useEffect(() => {
    const el = ref.current;
    if (!listed || el === null || typeof ResizeObserver === 'undefined') return;
    let height = el.clientHeight;
    const observer = new ResizeObserver(() => {
      const shownAgain = height === 0 && el.clientHeight > 0;
      height = el.clientHeight;
      if (opening.current || shownAgain) toBottom(el);
    });
    observer.observe(el);
    for (const item of Array.from(el.children)) observer.observe(item);
    return () => observer.disconnect();
  }, [listed, toBottom]);

  return { ref, onScroll, snapshot, hold, release };
}
