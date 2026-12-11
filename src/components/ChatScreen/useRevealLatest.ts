import { type RefObject, useLayoutEffect, useRef } from 'react';

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

const prefersReducedMotion = () =>
  typeof window.matchMedia === 'function' && window.matchMedia(REDUCED_MOTION).matches;

const maxTopOf = (el: HTMLElement) => el.scrollHeight - el.clientHeight;

// 項目が足されて送り始めてからこの間に中身が伸びたら、続きもなめらかに送る。質問カード（A2UI）は、足された描画の後に
// 中身が入って伸びる。送り先がその時点の一番下より下だと、ブラウザは一番下で送りを止めるので、伸びた分を瞬時に跳ばないようにする
export const LATE_RENDER_MS = 1000;

// display: none（たたんだチャット）の要素は箱を持たない。高さ 0 だけでは、ウィンドウが低くて潰れたときと区別できない
const isHidden = (el: HTMLElement) => el.getClientRects().length === 0;

/** 会話の欄の index 番目の項目の先頭が、欄の上端に来る scrollTop */
function headOf(el: HTMLElement, index: number): number {
  const item = el.children[index] as Element;
  return el.scrollTop + item.getBoundingClientRect().top - el.getBoundingClientRect().top;
}

// ユーザーが自分で動かした印。中身が伸びたときのブラウザの位置の調整（scroll anchoring）と、ユーザーのスクロールは
// scroll イベントでは区別できないので、入力で判定する
const POINTER_INPUTS = ['touchstart', 'pointerdown'] as const;

// WheelEvent.deltaMode が行単位（DOM_DELTA_LINE）のときの 1 行の高さ。ブラウザごとに違うので、おおよその値
const WHEEL_LINE_PX = 40;

/** smooth: なめらかに送る（途中ならその先を送り直す）・auto: scrollTo で瞬時に・set: scrollTop で瞬時に */
type Placing = 'smooth' | 'auto' | 'set';

// 欄の外にフォーカスがあってもページや欄をスクロールするキー。キーは document で受ける
const SCROLL_KEYS = new Set([' ', 'PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'Home', 'End']);

// 文字を打つ input の type。チェックボックス・ラジオ・ボタンなどでの PageUp などは欄をスクロールする
const TEXT_INPUT_TYPES = new Set([
  'text',
  'search',
  'email',
  'url',
  'tel',
  'password',
  'number',
  'date',
  'datetime-local',
  'month',
  'week',
  'time',
]);

/** 文字を入力している要素か。そこで押したキーは入力で、スクロールではない（次のメッセージを打ち始めても送りを止めない） */
function isTyping(target: EventTarget | undefined): boolean {
  return (
    (target instanceof HTMLInputElement && TEXT_INPUT_TYPES.has(target.type)) ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof Element &&
      target.closest(
        '[contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]',
      ) !== null)
  );
}

/**
 * 会話の欄をスクロールするキーか。欄の中か、どこにもフォーカスが無い（body）ときのスクロールのキーだけ。
 * 欄の外のボタンでの Space などは欄を動かさない。Shadow DOM（質問カード）の中は、composedPath で元の要素を見る
 */
function scrollsList(event: KeyboardEvent, el: HTMLElement): boolean {
  const path = event.composedPath();
  const origin = path[0];
  if (!SCROLL_KEYS.has(event.key) || isTyping(origin)) return false;
  return (
    origin === document.body ||
    origin === document.documentElement ||
    origin === document ||
    // contains は Shadow DOM の中を見ないので、イベントの経路に欄があるかで見る
    path.includes(el)
  );
}

/** Ctrl＋ホイール（拡大縮小・トラックパッドのピンチ）でも、横のホイールでもない、縦のスクロールか */
const isVerticalWheel = (event: WheelEvent) =>
  !event.ctrlKey && event.deltaY !== 0 && Math.abs(event.deltaY) >= Math.abs(event.deltaX);

/**
 * スクロールする会話の欄で、新しい発言の先頭を見せる（一番下には張り付かない）。
 * 開いたとき・たたんだチャットを開いたときは最後の項目、項目が足されたら足された最初の AI 側の項目
 * （すべて自分の発言ならその最初）を「見せる先」にし、その先頭を欄の上端へ送る（開いたときは瞬時、足されたときはなめらか）。
 * 見せる先は、ユーザーが自分で操作するまで上端に保つ（遅れて描画されるカード・幅の変化で中身が伸びても置き直す）。
 * 操作したら手放し、その後はこちらから動かさない。mine は各項目が自分の発言か（会話の欄がまだ無いときは null）
 */
export function useRevealLatest<T extends HTMLElement>(
  mine: readonly boolean[] | null,
): RefObject<T | null> {
  const ref = useRef<T>(null);
  const shown = useRef<number | null>(null);
  // 見せる先の項目の位置。ユーザーが操作したら null
  const target = useRef<number | null>(null);
  // なめらかに送っている途中
  const animating = useRef(false);
  // 項目が足されてなめらかに送り始めた時刻（performance.now()）。開いたとき・瞬時に送ったときは 0
  const revealedAt = useRef(0);
  const observer = useRef<ResizeObserver | null>(null);
  // 見せる先の先頭を上端へ置く関数。会話の欄があるときだけある
  const placeRef = useRef<((behavior: Placing) => void) | null>(null);

  const listed = mine !== null;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!listed || el === null) return;

    // なめらかに送っている途中のホイールは、ブラウザに任せない。Chromium はこちらの送りをホイールで止めず、
    // instant の scrollTo で止めると、まだ反映されていないホイールの移動まで打ち消すことがある。
    // ホイールを受け止め、送りを止めるのと同時にホイールの分だけこちらで動かす
    const wheeledWhileAnimating = (event: WheelEvent) => {
      // 拡大縮小・横のホイールは操作ではないので、見せる先は保ったまま送りだけ止める
      if (!isVerticalWheel(event)) {
        stop();
        return;
      }
      event.preventDefault();
      const unit = [1, WHEEL_LINE_PX, el.clientHeight][event.deltaMode] as number;
      const top = el.scrollTop + event.deltaY * unit;
      setAnimating(false);
      target.current = null;
      el.scrollTo({ top, behavior: 'instant' });
    };
    // ホイールを止められる（passive でない）リスナーは、ブラウザがスクロールを別のスレッドで進められなくなるので、送っている間だけ付ける
    const setAnimating = (on: boolean) => {
      if (on === animating.current) return;
      animating.current = on;
      if (on) el.addEventListener('wheel', wheeledWhileAnimating, { passive: false });
      else el.removeEventListener('wheel', wheeledWhileAnimating);
    };

    // 見せる先の先頭を上端へ置く。なめらかに送っている途中なら、新しい位置へ送り直す
    const place = (behavior: Placing) => {
      if (target.current === null || isHidden(el)) return;
      const top = headOf(el, target.current);
      setAnimating(behavior === 'smooth');
      if (behavior === 'set') el.scrollTop = top;
      else el.scrollTo({ top, behavior });
      // 動く先が無い（会話が欄に収まっている・もう着いている）と scroll も scrollend も起きず、送り終えたことを知れない
      arrived();
    };
    placeRef.current = place;

    const lateRender = () =>
      revealedAt.current !== 0 && performance.now() - revealedAt.current <= LATE_RENDER_MS;

    const stop = () => {
      // Chromium は、こちらが始めたなめらかな送りを、ユーザーの操作では止めない
      if (animating.current) el.scrollTo({ top: el.scrollTop, behavior: 'instant' });
      setAnimating(false);
    };
    const release = () => {
      stop();
      target.current = null;
    };
    const arrived = () => {
      if (target.current === null) return;
      const top = Math.min(headOf(el, target.current), maxTopOf(el));
      if (Math.abs(el.scrollTop - top) <= 1) setAnimating(false);
    };
    for (const input of POINTER_INPUTS) el.addEventListener(input, release, { passive: true });
    const wheeled = (event: WheelEvent) => {
      if (!animating.current && isVerticalWheel(event)) release();
    };
    el.addEventListener('wheel', wheeled, { passive: true });
    const keyed = (event: KeyboardEvent) => {
      if (scrollsList(event, el)) release();
    };
    document.addEventListener('keydown', keyed);
    // scrollend の無いブラウザでは、送り先に着いたことを scroll で知る
    el.addEventListener('scroll', arrived, { passive: true });
    el.addEventListener('scrollend', arrived);

    let hidden = isHidden(el);
    const watcher =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            const shownAgain = hidden && !isHidden(el);
            hidden = isHidden(el);
            if (shownAgain) {
              // たたんでいたチャットを開いたら、手放していても最後の項目を見せる
              target.current = el.children.length === 0 ? null : el.children.length - 1;
              setAnimating(false);
              revealedAt.current = 0;
            }
            place(animating.current || lateRender() ? 'smooth' : 'set');
          });
    watcher?.observe(el);
    observer.current = watcher;
    return () => {
      for (const input of POINTER_INPUTS) el.removeEventListener(input, release);
      el.removeEventListener('wheel', wheeled);
      setAnimating(false);
      document.removeEventListener('keydown', keyed);
      el.removeEventListener('scroll', arrived);
      el.removeEventListener('scrollend', arrived);
      watcher?.disconnect();
      observer.current = null;
      placeRef.current = null;
    };
  }, [listed]);

  // 描画の前に位置を決める（開いた直後に一番上が一瞬見えないように）
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null || mine === null) {
      // 会話の欄が消えたら、次に出たときは開いたときとして扱う
      shown.current = null;
      target.current = null;
      revealedAt.current = 0;
      return;
    }
    const before = shown.current;
    if (before === mine.length) return;
    shown.current = mine.length;
    for (const item of Array.from(el.children).slice(before ?? 0)) observer.current?.observe(item);
    if (mine.length === 0) {
      target.current = null;
      return;
    }
    // 会話は後ろに足すだけで減らない。減ったのは別の会話に変わったときなので、開いたときとして扱う
    if (before === null || mine.length < before) {
      target.current = mine.length - 1;
      revealedAt.current = 0;
      placeRef.current?.('set');
      return;
    }
    const reply = mine.findIndex((isMine, index) => index >= before && !isMine);
    target.current = reply === -1 ? before : reply;
    const reduced = prefersReducedMotion();
    revealedAt.current = reduced ? 0 : performance.now();
    placeRef.current?.(reduced ? 'auto' : 'smooth');
  }, [mine]);

  return ref;
}
