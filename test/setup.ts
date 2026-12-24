import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// vitest の globals を使わないため RTL の自動 cleanup が効かない。明示的に呼ぶ
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  // 編集の途中の内容などを、次のテストに残さない（node 環境のテストには window が無い）
  if (typeof window !== 'undefined') window.localStorage.clear();
});
