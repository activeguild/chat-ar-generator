// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { describe, expect, it, vi } from 'vitest';

const startDev = vi.hoisted(() => vi.fn(async () => null));
vi.mock('./dev-server.ts', () => ({ startDev }));

describe('dev', () => {
  it('引数と作業フォルダで開発サーバーを起動する', async () => {
    const argv = process.argv;
    process.argv = ['node', 'scripts/dev.ts', '--https'];
    await import('./dev.ts');
    process.argv = argv;
    expect(startDev).toHaveBeenCalledWith(['--https'], process.cwd());
  });

  // pnpm dev は Node が TypeScript をそのまま読む。Vitest と違い、拡張子の無い import は解決できない
  it('Node がそのまま読める（import に拡張子が付いている）', () => {
    const output = execFileSync(
      process.execPath,
      ['-e', "import('./scripts/dev-server.ts').then((m) => console.log(typeof m.startDev))"],
      { cwd: process.cwd(), encoding: 'utf8' },
    );
    expect(output.trim()).toBe('function');
  });
});
