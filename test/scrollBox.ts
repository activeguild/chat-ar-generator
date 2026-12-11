import { vi } from 'vitest';

const KEYS = ['scrollHeight', 'clientHeight', 'scrollTop', 'scrollTo', 'getClientRects'] as const;

/**
 * 要素の高さとスクロールの API を差し替える（jsdom はレイアウトを計算せず、scrollTo も無い）。
 * すべての要素が同じ box を共有するので、スクロールする要素が 1 つの画面で使う。戻すには restore を呼ぶ。
 * scrollTop に入れた値は、ブラウザと同じく 0〜(scrollHeight - clientHeight) に丸める。
 * hidden を true にすると、display: none の要素と同じく getClientRects が空になる
 */
export function stubScrollBox(initial: { scrollHeight: number; clientHeight: number }) {
  const box = { ...initial, scrollTop: 0, hidden: false };
  const scrollTo = vi.fn();
  const originals = KEYS.map(
    (key) => [key, Object.getOwnPropertyDescriptor(HTMLElement.prototype, key)] as const,
  );
  Object.defineProperties(HTMLElement.prototype, {
    scrollHeight: { configurable: true, get: () => box.scrollHeight },
    clientHeight: { configurable: true, get: () => box.clientHeight },
    scrollTop: {
      configurable: true,
      get: () => box.scrollTop,
      set: (value: number) => {
        box.scrollTop = Math.max(0, Math.min(value, box.scrollHeight - box.clientHeight));
      },
    },
    scrollTo: { configurable: true, value: scrollTo },
    getClientRects: {
      configurable: true,
      value: () => (box.hidden ? [] : [new DOMRect(0, 0, 100, box.clientHeight)]),
    },
  });
  return {
    box,
    scrollTo,
    restore() {
      for (const [key, original] of originals) {
        if (original === undefined) Reflect.deleteProperty(HTMLElement.prototype, key);
        else Object.defineProperty(HTMLElement.prototype, key, original);
      }
    },
  };
}

/**
 * 会話の欄（ol）の項目（li）の位置を差し替える。どの項目も高さ itemHeight で上から順に並び、
 * n 番目（0 始まり）の項目の先頭は、欄の上端から n * itemHeight - scrollTop の位置にある（jsdom にはレイアウトが無い）
 */
export function stubItemRects(
  box: { scrollTop: number; clientHeight: number },
  itemHeight: number,
) {
  vi.spyOn(HTMLOListElement.prototype, 'getBoundingClientRect').mockImplementation(
    () => new DOMRect(0, 50, 100, box.clientHeight),
  );
  vi.spyOn(HTMLLIElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLLIElement,
  ) {
    const index = Array.from(this.parentElement?.children ?? []).indexOf(this);
    return new DOMRect(0, 50 + index * itemHeight - box.scrollTop, 100, itemHeight);
  });
}
