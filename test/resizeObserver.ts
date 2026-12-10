import { act } from '@testing-library/react';
import { vi } from 'vitest';

/** window.ResizeObserver を差し替え、大きさの変化を後から起こせるようにする（jsdom には無い） */
export function stubResizeObserver() {
  const callbacks = new Set<() => void>();
  const observed: Element[] = [];
  const disconnect = vi.fn();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      private readonly callback: () => void;
      constructor(callback: () => void) {
        this.callback = callback;
      }
      observe(target: Element) {
        observed.push(target);
        callbacks.add(this.callback);
      }
      disconnect() {
        callbacks.delete(this.callback);
        disconnect();
      }
    },
  );
  return {
    observed,
    disconnect,
    fire() {
      act(() => {
        for (const callback of callbacks) callback();
      });
    },
  };
}
