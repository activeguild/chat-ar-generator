// @vitest-environment node
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { type Chromium, checkQaEnv } from './check-qa-env.ts';

const fakeChromium = (status: number | null = 200, gotoError?: Error) => {
  const close = vi.fn(async () => {});
  const goto = vi.fn(async () => {
    if (gotoError) throw gotoError;
    return status === null ? null : { status: () => status };
  });
  const chromium: Chromium = {
    launch: async () => ({ version: () => '158.0', newPage: async () => ({ goto }), close }),
  };
  return { chromium, close, goto };
};

describe('checkQaEnv', () => {
  it('import と起動ができれば、url が無くても問題なし（ブラウザは閉じる）', async () => {
    const { chromium, close, goto } = fakeChromium();
    const log = vi.fn();
    expect(await checkQaEnv(async () => ({ chromium }), undefined, log)).toEqual([]);
    expect(log.mock.calls).toEqual([['playwright: import OK'], ['chromium: 158.0']]);
    expect(goto).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('url に到達できれば問題なし（タイムアウト付きで開く）', async () => {
    const { chromium, close, goto } = fakeChromium(200);
    const log = vi.fn();
    expect(await checkQaEnv(async () => ({ chromium }), 'http://localhost:3000', log)).toEqual([]);
    expect(goto).toHaveBeenCalledWith('http://localhost:3000', { timeout: 15_000 });
    expect(log).toHaveBeenCalledWith('http://localhost:3000: HTTP 200');
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('HTTP 399 までは到達、400 以上は問題', async () => {
    expect(await checkQaEnv(async () => fakeChromiumModule(399), 'http://x', vi.fn())).toEqual([]);
    expect(await checkQaEnv(async () => fakeChromiumModule(400), 'http://x', vi.fn())).toEqual([
      'http://x が HTTP 400 を返しました',
    ]);
  });

  it('応答が無い・開けないときは問題にし、ブラウザは閉じる', async () => {
    const none = fakeChromium(null);
    expect(
      await checkQaEnv(async () => ({ chromium: none.chromium }), 'http://x', vi.fn()),
    ).toEqual(['http://x に到達できません（応答がありません）']);
    expect(none.close).toHaveBeenCalledTimes(1);

    const failed = fakeChromium(200, new Error('ECONNREFUSED'));
    expect(
      await checkQaEnv(async () => ({ chromium: failed.chromium }), 'http://x', vi.fn()),
    ).toEqual(['http://x に到達できません: Error: ECONNREFUSED']);
    expect(failed.close).toHaveBeenCalledTimes(1);
  });

  it('playwright を import できなければ、直し方つきで問題にする', async () => {
    const log = vi.fn();
    const problems = await checkQaEnv(
      async () => {
        throw new Error('Cannot find package');
      },
      undefined,
      log,
    );
    expect(problems).toEqual([
      'playwright を import できません（pnpm install --frozen-lockfile）: Error: Cannot find package',
    ]);
    expect(log).not.toHaveBeenCalled();
  });

  it('Chromium を起動できなければ、直し方つきで問題にする', async () => {
    const chromium: Chromium = {
      launch: async () => {
        throw new Error('Executable doesn’t exist');
      },
    };
    const log = vi.fn();
    expect(await checkQaEnv(async () => ({ chromium }), undefined, log)).toEqual([
      'Chromium を起動できません（pnpm qa:install）: Error: Executable doesn’t exist',
    ]);
    expect(log.mock.calls).toEqual([['playwright: import OK']]);
  });
});

function fakeChromiumModule(status: number) {
  return { chromium: fakeChromium(status).chromium };
}

describe('package.json の playwright', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as {
    devDependencies: Record<string, string>;
    scripts: Record<string, string>;
  };

  it('devDependencies に、範囲指定なし（^ ~ なし）の固定バージョンで入っている', () => {
    expect(pkg.devDependencies.playwright).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('Chromium のインストールと環境確認のスクリプトがある', () => {
    expect(pkg.scripts['qa:install']).toBe('playwright install chromium');
    expect(pkg.scripts['qa:check']).toBe('node scripts/check-qa-env.ts');
  });
});

describe('読み込み時', () => {
  const originalArgv = process.argv;
  afterEach(() => {
    process.argv = originalArgv;
    process.exitCode = undefined;
    vi.doUnmock('playwright');
  });

  async function load(argv: string[], launch: Chromium['launch']) {
    vi.resetModules();
    process.argv = ['node', ...argv];
    vi.doMock('playwright', () => ({ chromium: { launch } }));
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await import('./check-qa-env.ts');
    return { log: error, error };
  }

  it('起点でなければ何も起動しない', async () => {
    const launch = vi.fn();
    await load(['/x/other.ts'], launch);
    expect(launch).not.toHaveBeenCalled();
  });

  it('起点で環境が整っていれば exit 0', async () => {
    const { chromium } = fakeChromium();
    const { log } = await load(['/x/check-qa-env.ts'], chromium.launch);
    expect(log).toHaveBeenCalledWith('chromium: 158.0');
    expect(process.exitCode).toBe(0);
  });

  it('起点で問題があれば、説明を出して exit 1', async () => {
    const { error } = await load(['/x/check-qa-env.ts'], async () => {
      throw new Error('no browser');
    });
    expect(error).toHaveBeenCalledWith(expect.stringContaining('Chromium を起動できません'));
    expect(process.exitCode).toBe(1);
  });

  it('起点で url を渡すと、そのページを開く', async () => {
    const { chromium, goto } = fakeChromium(500);
    const { error } = await load(['/x/check-qa-env.ts', 'http://localhost:3000'], chromium.launch);
    expect(goto).toHaveBeenCalledWith('http://localhost:3000', expect.anything());
    expect(error).toHaveBeenCalledWith('http://localhost:3000 が HTTP 500 を返しました');
    expect(process.exitCode).toBe(1);
  });
});
