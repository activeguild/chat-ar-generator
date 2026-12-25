import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// jsdom には scrollIntoView が無い（node で走るテストには Element も無い）
if (typeof Element !== 'undefined') Element.prototype.scrollIntoView = () => {};

// vitest の globals を使わないため RTL の自動 cleanup が効かない。明示的に呼ぶ
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
