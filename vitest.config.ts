import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// テスト・カバレッジの対象。アプリ本体に加えて、品質ゲートを支える開発用スクリプトも含める
const SOURCES = ['src', 'scripts', 'mutators', '.claude/hooks'];

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['test/setup.ts'],
    include: [...SOURCES.map((dir) => `${dir}/**/*.test.{ts,tsx}`)],
    css: { modules: { classNameStrategy: 'non-scoped' } },
    coverage: {
      provider: 'v8',
      include: SOURCES.map((dir) => `${dir}/**/*.{ts,tsx}`),
      exclude: ['**/*.test.{ts,tsx}', '**/*.d.ts'],
      reporter: ['text', 'lcov', 'json-summary'],
      thresholds: { lines: 100, functions: 100, branches: 100, statements: 100 },
    },
  },
});
