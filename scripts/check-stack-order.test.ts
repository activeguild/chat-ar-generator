// @vitest-environment node
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  checkStackOrder,
  fetchParentLookup,
  MAX_DEPTH,
  run,
  stackDepth,
} from './check-stack-order.ts';

/** head ブランチ名 → その PR の base。無ければ「その名前を head にする開いた PR は無い」 */
const lookupOf = (bases: Record<string, string>) => async (headRef: string) =>
  headRef in bases ? { base: bases[headRef] as string } : null;

describe('stackDepth（この PR を 1 段目として、base を辿って数える）', () => {
  it('base が main なら 1 段', async () => {
    expect(await stackDepth('main', lookupOf({}))).toEqual({ depth: 1, cycle: false });
  });

  it('main ← a ← b ← c の c は 3 段（base は b）', async () => {
    const lookup = lookupOf({ b: 'a', a: 'main' });
    expect(await stackDepth('b', lookup)).toEqual({ depth: 3, cycle: false });
  });

  it('main ← a ← b ← c ← d の d は 4 段（base は c）', async () => {
    const lookup = lookupOf({ c: 'b', b: 'a', a: 'main' });
    expect(await stackDepth('c', lookup)).toEqual({ depth: 4, cycle: false });
  });

  it('base の PR が開いていなければ、そこで数えるのをやめる', async () => {
    expect(await stackDepth('a', lookupOf({}))).toEqual({ depth: 2, cycle: false });
  });

  it('base の連鎖が循環していれば、無限に辿らず cycle を返す', async () => {
    const lookup = lookupOf({ a: 'b', b: 'a' });
    expect(await stackDepth('a', lookup)).toEqual({ depth: 3, cycle: true });
  });

  it('自分自身を base にする PR の連鎖も cycle', async () => {
    expect(await stackDepth('a', lookupOf({ a: 'a' }))).toEqual({ depth: 2, cycle: true });
  });

  it('main 以外を基準にも使える（既定は main）', async () => {
    expect(await stackDepth('develop', lookupOf({}), 'develop')).toEqual({
      depth: 1,
      cycle: false,
    });
  });
});

describe('checkStackOrder', () => {
  it('上限は 3 段', () => {
    expect(MAX_DEPTH).toBe(3);
  });

  it('base が main なら通る', async () => {
    expect(await checkStackOrder('main', lookupOf({}))).toBeNull();
  });

  it('base が main でなければ、親を先にマージして base を main に付け替えるよう案内して失敗する', async () => {
    const reason = await checkStackOrder('a', lookupOf({ a: 'main' }));
    expect(reason).toContain('base が main ではありません（a）');
    expect(reason).toContain(
      '親の PR（a）を先に main へマージし、この PR の base を main に付け替えてください',
    );
  });

  it('3 段目の PR も、親が main にマージされるまでは失敗する（段数の検査は通る）', async () => {
    const reason = await checkStackOrder('b', lookupOf({ b: 'a', a: 'main' }));
    expect(reason).toContain('base が main ではありません（b）');
    expect(reason).not.toContain('段');
  });

  it('4 段目の PR は、上限 3 段を超えると原因を示して失敗する', async () => {
    const reason = await checkStackOrder('c', lookupOf({ c: 'b', b: 'a', a: 'main' }));
    expect(reason).toContain('積み上げが 4 段');
    expect(reason).toContain('上限は 3 段');
  });

  it('上限ちょうどの 3 段は段数では落とさない（境界）', async () => {
    const reason = await checkStackOrder('b', lookupOf({ b: 'a', a: 'main' }));
    expect(reason).not.toContain('上限');
  });

  it('base の連鎖が循環していれば、原因を示して失敗する', async () => {
    const reason = await checkStackOrder('a', lookupOf({ a: 'b', b: 'a' }));
    expect(reason).toContain('循環');
  });

  it('base の PR が開いていないとき（親がマージ済みで base が残っているなど）は、親をマージするよう案内せず、base の付け替えを案内して失敗する', async () => {
    const reason = await checkStackOrder('gone', lookupOf({}));
    expect(reason).toContain('base の gone を head にする開いた PR がありません');
    expect(reason).toContain('base を main に付け替えてください');
    expect(reason).not.toContain('先に main へマージ');
  });
});

describe('fetchParentLookup（GitHub の API で、head を指定して開いている PR を探す）', () => {
  const respond = (body: unknown, ok = true, status = 200) =>
    vi.fn(async () => ({ ok, status, json: async () => body }));

  it('owner:ブランチ名で絞り込み、タイムアウトと認証つきで呼ぶ', async () => {
    const fetchMock = respond([{ base: { ref: 'main' } }]);
    const lookup = fetchParentLookup('o/r', 'tok', fetchMock as unknown as typeof fetch);
    expect(await lookup('feat/x')).toEqual({ base: 'main' });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      'https://api.github.com/repos/o/r/pulls?state=open&head=o%3Afeat%2Fx&per_page=1',
    );
    expect(init.headers).toEqual({
      Authorization: 'Bearer tok',
      Accept: 'application/vnd.github+json',
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('開いている PR が無ければ null', async () => {
    const lookup = fetchParentLookup('o/r', 't', respond([]) as unknown as typeof fetch);
    expect(await lookup('x')).toBeNull();
  });

  it('API が失敗したら、通さずに例外にする（ステータスを含める）', async () => {
    const lookup = fetchParentLookup(
      'o/r',
      't',
      respond({}, false, 403) as unknown as typeof fetch,
    );
    await expect(lookup('x')).rejects.toThrow('GitHub の API が 403 を返しました');
  });
});

describe('run', () => {
  const env = { BASE_REF: 'main', GITHUB_REPOSITORY: 'o/r', GITHUB_TOKEN: 't' };

  it('base が main なら 0（API は呼ばない）', async () => {
    const fetchMock = vi.fn();
    const err = vi.fn();
    expect(await run(env, fetchMock as unknown as typeof fetch, err)).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(err).not.toHaveBeenCalled();
  });

  it('base が main でなければ、理由を出して 1', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => [{ base: { ref: 'main' } }],
    }));
    const err = vi.fn();
    const code = await run({ ...env, BASE_REF: 'a' }, fetchMock as unknown as typeof fetch, err);
    expect(code).toBe(1);
    expect(String(err.mock.calls[0]?.[0])).toContain('base が main ではありません（a）');
  });

  it('API の失敗は、原因を出して 1（通さない）', async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error('network down');
    });
    const err = vi.fn();
    const code = await run({ ...env, BASE_REF: 'a' }, fetchMock as unknown as typeof fetch, err);
    expect(code).toBe(1);
    expect(err.mock.calls).toEqual([['stack-order を判定できませんでした: network down']]);
  });

  it('Error でない例外も文字列にして出す', async () => {
    const fetchMock = vi.fn(async () => {
      throw 'boom';
    });
    const err = vi.fn();
    await run({ ...env, BASE_REF: 'a' }, fetchMock as unknown as typeof fetch, err);
    expect(err.mock.calls).toEqual([['stack-order を判定できませんでした: boom']]);
  });

  it.each([
    ['BASE_REF', { ...env, BASE_REF: undefined }],
    ['GITHUB_REPOSITORY', { ...env, BASE_REF: 'a', GITHUB_REPOSITORY: undefined }],
    ['GITHUB_TOKEN', { ...env, BASE_REF: 'a', GITHUB_TOKEN: undefined }],
  ])('%s が無ければ、通さずに 1', async (name, bad) => {
    const err = vi.fn();
    expect(await run(bad, vi.fn() as unknown as typeof fetch, err)).toBe(1);
    expect(err.mock.calls).toEqual([[`環境変数 ${name} がありません`]]);
  });
});

describe('読み込み時', () => {
  const originalArgv = process.argv;
  afterEach(() => {
    process.argv = originalArgv;
    process.exitCode = undefined;
    vi.unstubAllEnvs();
  });

  const load = async (argv1: string) => {
    vi.resetModules();
    process.argv = ['node', argv1];
    vi.stubEnv('BASE_REF', 'main');
    await import('./check-stack-order.ts');
    await new Promise((resolve) => setTimeout(resolve, 0));
  };

  it('起点でなければ何もしない', async () => {
    process.exitCode = 5;
    await load('/x/other.ts');
    expect(process.exitCode).toBe(5);
  });

  it('起点で base が main なら exit 0', async () => {
    process.exitCode = 5;
    await load('/x/check-stack-order.ts');
    expect(process.exitCode).toBe(0);
  });
});

describe('CI のワークフロー（仕様 R2・R3）', () => {
  const ci = readFileSync('.github/workflows/ci.yml', 'utf8');

  it('stack-order ジョブが PR で動き、base と段数を判定するスクリプトを実行する', () => {
    expect(ci).toContain('stack-order:');
    expect(ci).toContain('name: Stack order (stacked PR)');
    expect(ci).toContain('node "$guard/scripts/check-stack-order.ts"');
  });

  it('判定のスクリプトは PR 側ではなく、ベースのブランチのものを使う', () => {
    expect(ci).toContain(`git show "origin/\${BASE_REF}:scripts/check-stack-order.ts"`);
  });

  it('GitHub の API を読むための権限だけを足す（pull-requests: read）', () => {
    const job = ci.slice(ci.indexOf('  stack-order:'), ci.indexOf('  security:'));
    expect(job).toMatch(/permissions:\n\s+contents: read\n\s+pull-requests: read/);
  });

  it('base の付け替え（edited）でも判定し直す', () => {
    expect(ci).toMatch(/types:\s*\[[^\]]*\bedited\b[^\]]*\]/);
  });

  it('ラベル・本文の編集の実行は、コードの実行とは別の concurrency グループにする（実行中の品質ゲートをキャンセルしない）', () => {
    expect(ci).toContain(
      `contains(fromJSON('["labeled","unlabeled","edited"]'), github.event.action) && 'meta' || 'code'`,
    );
  });
});
