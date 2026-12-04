// @vitest-environment node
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
});
