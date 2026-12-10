import { vi } from 'vitest';

const KEYS = ['scrollHeight', 'clientHeight', 'scrollTop', 'scrollTo'] as const;

/**
 * 要素の高さとスクロールの API を差し替える（jsdom はレイアウトを計算せず、scrollTo も無い）。
 * すべての要素が同じ box を共有するので、スクロールする要素が 1 つの画面で使う。戻すには restore を呼ぶ
 */
export function stubScrollBox(initial: { scrollHeight: number; clientHeight: number }) {
  const box = { ...initial, scrollTop: 0 };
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
        box.scrollTop = value;
      },
    },
    scrollTo: { configurable: true, value: scrollTo },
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
