import { defineConfig } from '@mizchi/mutator';

export default defineConfig({
  include: ['src/**/*.{ts,tsx}', 'scripts/**/*.ts', 'mutators/**/*.ts', '.claude/hooks/**/*.ts'],
  // `**` はドットで始まるディレクトリに一致しないため、.claude 配下は明示する
  exclude: ['**/*.test.{ts,tsx}', '.claude/hooks/**/*.test.ts', '**/*.d.ts'],
  plugins: ['./mutators/react-hook-deps.ts'],
  vitestConfig: 'vitest.config.ts',
  reporters: ['text', 'json', 'html'],
  failOnSurvived: true,
});
