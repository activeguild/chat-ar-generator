import { act } from '@testing-library/react';
import { vi } from 'vitest';

/** window.matchMedia を差し替え、幅の切り替えを後から起こせるようにする（jsdom には無い） */
export function stubMatchMedia(initial: boolean) {
  let matches = initial;
  const listeners = new Set<() => void>();
  const matchMedia = vi.fn((query: string) => ({
    get matches() {
      return matches;
    },
    media: query,
    // 本物と同じく、幅の変化は 'change' で登録したものにだけ届き、解除も 'change' で行う必要がある
    addEventListener: (type: string, listener: () => void) => {
      if (type === 'change') listeners.add(listener);
    },
    removeEventListener: (type: string, listener: () => void) => {
      if (type === 'change') listeners.delete(listener);
    },
  }));
  vi.stubGlobal('matchMedia', matchMedia);
  return {
    matchMedia,
    listeners,
    set(next: boolean) {
      matches = next;
      act(() => {
        for (const listener of listeners) listener();
      });
    },
  };
}
