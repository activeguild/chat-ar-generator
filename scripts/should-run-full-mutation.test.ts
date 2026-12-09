// @vitest-environment node
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  decide,
  FULL_JOB_NAME,
  fetchTested,
  isEvenWeek,
  run,
  slotStart,
  WEEK_MS,
} from './should-run-full-mutation.ts';

const jst = (iso: string) => Date.parse(`${iso}+09:00`);

describe('slotStart（その週の月曜 3:00 日本時間）', () => {
  it('月曜 3:00 ちょうどはその週の枠', () => {
    expect(slotStart(jst('2026-12-21T03:00:00'))).toBe(jst('2026-12-21T03:00:00'));
  });

  it('定期実行が遅れて 9:00 に起動しても、同じ週の枠', () => {
    expect(slotStart(jst('2026-12-21T09:00:00'))).toBe(jst('2026-12-21T03:00:00'));
  });

  it('月曜 2:59:59 は前の週の枠', () => {
    expect(slotStart(jst('2026-12-21T02:59:59'))).toBe(jst('2026-12-14T03:00:00'));
  });

  it('1 週間は 7 日', () => {
    expect(WEEK_MS).toBe(7 * 24 * 60 * 60 * 1000);
  });
});

describe('isEvenWeek（1970-01-05 の月曜から数えた週の番号が偶数か）', () => {
  it.each([
    ['2026-12-07T03:00:00', true],
    ['2026-12-14T03:00:00', false],
    ['2026-12-21T03:00:00', true],
    ['2026-12-21T02:59:59', false],
    ['2027-01-04T03:00:00', true],
  ])('%s は %s', (at, expected) => {
    expect(isEvenWeek(jst(at))).toBe(expected);
  });
});

describe('decide（仕様 R2〜R4）', () => {
  /** 履歴を読む関数。呼ばれたかを見られるようにする */
  const history = (tested: boolean) => vi.fn(async () => tested);

  it.each([['2026-12-21T03:00:00'], ['2027-01-04T03:00:00'], ['2026-12-21T09:00:00']])(
    '偶数週（%s）で、今の main で全体が成功した記録が無ければ動かす',
    async (at) => {
      const isTested = history(false);
      expect(await decide('schedule', jst(at), isTested)).toEqual({
        run: true,
        reason:
          '偶数週で、今の main のコミットで全体のミューテーションテストが成功した記録が無いため実行します',
      });
      expect(isTested).toHaveBeenCalledTimes(1);
    },
  );

  it.each([['2026-12-14T03:00:00'], ['2026-12-28T03:00:00']])(
    '奇数週（%s）は、履歴を読まずに動かさない',
    async (at) => {
      const isTested = history(false);
      expect(await decide('schedule', jst(at), isTested)).toEqual({
        run: false,
        reason: '奇数週なので実行しません（2 週間に 1 回）',
      });
      expect(isTested).not.toHaveBeenCalled();
    },
  );

  it('今の main で全体が成功した記録があれば動かさない', async () => {
    expect(await decide('schedule', jst('2026-12-21T03:00:00'), history(true))).toEqual({
      run: false,
      reason: '今の main のコミットで全体のミューテーションテストが成功済みなので実行しません',
    });
  });

  it('手動の実行は、奇数週でも成功済みでも、履歴を読まずに動かす', async () => {
    const isTested = history(true);
    expect(await decide('workflow_dispatch', jst('2026-12-14T03:00:00'), isTested)).toEqual({
      run: true,
      reason: '手動の実行なので実行します',
    });
    expect(isTested).not.toHaveBeenCalled();
  });

  it('想定していないイベントは、履歴を読まずに例外にする', async () => {
    const isTested = history(false);
    await expect(decide('push', jst('2026-12-21T03:00:00'), isTested)).rejects.toThrow(
      '想定していないイベントです: push',
    );
    expect(isTested).not.toHaveBeenCalled();
  });
});

/** URL → 応答の本文。無い URL は 404 */
const fakeFetch = (routes: Record<string, unknown>) =>
  vi.fn(async (url: string) =>
    url in routes
      ? new Response(JSON.stringify(routes[url]), { status: 200 })
      : new Response('{}', { status: 404 }),
  );

const API = 'https://api.github.com/repos/o/r';
/** sha の main での成功した実行の一覧（GitHub の API の URL） */
const runsOf = (sha: string) =>
  `${API}/actions/workflows/mutation-full.yml/runs?branch=main&status=success&head_sha=${sha}&per_page=100`;
const jobsOf = (conclusion: string) => ({
  jobs: [
    { name: 'Decide', conclusion: 'success' },
    { name: FULL_JOB_NAME, conclusion },
  ],
});
const options = {
  headers: { Authorization: 'Bearer tok', Accept: 'application/vnd.github+json' },
  signal: expect.any(AbortSignal),
};

describe('fetchTested（仕様 R3）', () => {
  it('その SHA の main での成功した実行のうち、全体のジョブが成功したものがあれば true', async () => {
    const fetchFn = fakeFetch({
      [runsOf('bbb')]: { workflow_runs: [{ id: 3 }, { id: 2 }, { id: 1 }] },
      [`${API}/actions/runs/3/jobs?per_page=100`]: jobsOf('skipped'),
      [`${API}/actions/runs/2/jobs?per_page=100`]: jobsOf('success'),
      [`${API}/actions/runs/1/jobs?per_page=100`]: jobsOf('success'),
    });
    expect(await fetchTested('o/r', 'tok', 'bbb', fetchFn as unknown as typeof fetch)).toBe(true);
    expect(fetchFn.mock.calls).toEqual([
      [runsOf('bbb'), options],
      [`${API}/actions/runs/3/jobs?per_page=100`, options],
      [`${API}/actions/runs/2/jobs?per_page=100`, options],
    ]);
  });

  it('判定で飛ばした実行（全体が skipped）しか無ければ false', async () => {
    const fetchFn = fakeFetch({
      [runsOf('bbb')]: { workflow_runs: [{ id: 3 }] },
      [`${API}/actions/runs/3/jobs?per_page=100`]: jobsOf('skipped'),
    });
    expect(await fetchTested('o/r', 'tok', 'bbb', fetchFn as unknown as typeof fetch)).toBe(false);
  });

  it('全体のジョブが無い実行しか無ければ false', async () => {
    const fetchFn = fakeFetch({
      [runsOf('bbb')]: { workflow_runs: [{ id: 3 }] },
      [`${API}/actions/runs/3/jobs?per_page=100`]: {
        jobs: [{ name: 'Decide', conclusion: 'success' }],
      },
    });
    expect(await fetchTested('o/r', 'tok', 'bbb', fetchFn as unknown as typeof fetch)).toBe(false);
  });

  it('実行の一覧が空なら false', async () => {
    const fetchFn = fakeFetch({ [runsOf('bbb')]: { workflow_runs: [] } });
    expect(await fetchTested('o/r', 'tok', 'bbb', fetchFn as unknown as typeof fetch)).toBe(false);
  });

  it('実行の一覧が取れなければ例外にする', async () => {
    await expect(
      fetchTested('o/r', 'tok', 'bbb', fakeFetch({}) as unknown as typeof fetch),
    ).rejects.toThrow('GitHub の API が 404 を返しました');
  });

  it('ジョブの一覧が取れなければ例外にする', async () => {
    const fetchFn = fakeFetch({ [runsOf('bbb')]: { workflow_runs: [{ id: 3 }] } });
    await expect(
      fetchTested('o/r', 'tok', 'bbb', fetchFn as unknown as typeof fetch),
    ).rejects.toThrow('GitHub の API が 404 を返しました');
  });
});

describe('run', () => {
  const now = () => jst('2026-12-21T03:00:00');
  const env = {
    EVENT_NAME: 'schedule',
    CURRENT_SHA: 'bbb',
    GITHUB_REPOSITORY: 'o/r',
    GITHUB_TOKEN: 'tok',
    GITHUB_OUTPUT: '/out',
  };
  const history = (conclusion: string) =>
    fakeFetch({
      [runsOf('bbb')]: { workflow_runs: [{ id: 1 }] },
      [`${API}/actions/runs/1/jobs?per_page=100`]: jobsOf(conclusion),
    }) as unknown as typeof fetch;

  it('判定を GITHUB_OUTPUT に run=true で書き、理由をログに出して 0 を返す', async () => {
    const write = vi.fn();
    const log = vi.fn();
    expect(await run(env, now, history('skipped'), write, log)).toBe(0);
    expect(write.mock.calls).toEqual([['/out', 'run=true\n']]);
    expect(log.mock.calls).toEqual([
      [
        '偶数週で、今の main のコミットで全体のミューテーションテストが成功した記録が無いため実行します',
      ],
    ]);
  });

  it('CURRENT_SHA の記録を見て、成功済みなら run=false', async () => {
    const write = vi.fn();
    expect(await run(env, now, history('success'), write, vi.fn())).toBe(0);
    expect(write.mock.calls).toEqual([['/out', 'run=false\n']]);
  });

  it('手動の実行と奇数週は API を呼ばない', async () => {
    const fetchFn = vi.fn();
    const write = vi.fn();
    const dispatch = { ...env, EVENT_NAME: 'workflow_dispatch' };
    expect(await run(dispatch, now, fetchFn as unknown as typeof fetch, write, vi.fn())).toBe(0);
    const odd = () => jst('2026-12-14T03:00:00');
    expect(await run(env, odd, fetchFn as unknown as typeof fetch, write, vi.fn())).toBe(0);
    expect(fetchFn).not.toHaveBeenCalled();
    expect(write.mock.calls).toEqual([
      ['/out', 'run=true\n'],
      ['/out', 'run=false\n'],
    ]);
  });

  it.each(['EVENT_NAME', 'CURRENT_SHA', 'GITHUB_REPOSITORY', 'GITHUB_TOKEN', 'GITHUB_OUTPUT'])(
    '%s が無ければ、判定せずに 1',
    async (name) => {
      const write = vi.fn();
      const log = vi.fn();
      const bad = { ...env, [name]: '' };
      expect(await run(bad, now, vi.fn() as unknown as typeof fetch, write, log)).toBe(1);
      expect(write).not.toHaveBeenCalled();
      expect(log.mock.calls).toEqual([[`環境変数 ${name} がありません`]]);
    },
  );

  it('想定していないイベントは、判定せずに 1', async () => {
    const write = vi.fn();
    const log = vi.fn();
    const push = { ...env, EVENT_NAME: 'push' };
    expect(await run(push, now, vi.fn() as unknown as typeof fetch, write, log)).toBe(1);
    expect(write).not.toHaveBeenCalled();
    expect(log.mock.calls).toEqual([['判定できませんでした: 想定していないイベントです: push']]);
  });

  it('API が失敗したら、黙って飛ばさずに 1', async () => {
    const write = vi.fn();
    const log = vi.fn();
    expect(await run(env, now, fakeFetch({}) as unknown as typeof fetch, write, log)).toBe(1);
    expect(write).not.toHaveBeenCalled();
    expect(log.mock.calls).toEqual([['判定できませんでした: GitHub の API が 404 を返しました']]);
  });
});

describe('読み込み時', () => {
  const originalArgv = process.argv;
  afterEach(() => {
    process.argv = originalArgv;
    process.exitCode = undefined;
  });

  const load = async (argv1: string) => {
    vi.resetModules();
    process.argv = ['node', argv1];
    vi.stubEnv('EVENT_NAME', '');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await import('./should-run-full-mutation.ts');
    await new Promise((resolve) => setTimeout(resolve, 0));
  };

  it('起点でなければ何もしない', async () => {
    process.exitCode = 5;
    await load('/x/other.ts');
    expect(process.exitCode).toBe(5);
  });

  it('起点なら判定して終了コードを入れる', async () => {
    process.exitCode = 5;
    await load('/x/should-run-full-mutation.ts');
    expect(process.exitCode).toBe(1);
  });
});

describe('ci.yml（仕様 R1・R5・R6）', () => {
  const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
  const jobNames = [...ci.slice(ci.indexOf('\njobs:\n')).matchAll(/^ {2}([a-z-]+):$/gm)].map(
    (match) => match[1] as string,
  );
  /** ジョブの if の式（`${{` と `}}` の中身） */
  const condition = (name: string) => {
    const start = ci.indexOf(`\n  ${name}:\n`);
    const head = ci.slice(start, ci.indexOf('\n    steps:', start));
    return head.match(/\n {4}if: \$\{\{ (.*) \}\}\n/)?.[1];
  };
  const notMeta =
    "github.event.action != 'labeled' && github.event.action != 'unlabeled' && github.event.action != 'edited'";

  it('R6: Ready にしたとき（ready_for_review）に動く', () => {
    expect(ci).toMatch(/types:\s*\[[^\]]*\bready_for_review\b[^\]]*\]/);
  });

  it('決定事項 16: ドラフトに戻したとき（converted_to_draft）も起動し、実行中の Ready の CI を同じグループでキャンセルする', () => {
    expect(ci).toMatch(/types:\s*\[[^\]]*\bconverted_to_draft\b[^\]]*\]/);
    expect(ci).toContain(`cancel-in-progress: \${{ github.event_name == 'pull_request' }}`);
  });

  it('ジョブを全部拾えている（後から足したジョブは、下の条件を決めるまでここで落ちる）', () => {
    expect(jobNames).toEqual(['check', 'protected-files', 'stack-order', 'security', 'sast']);
  });

  it.each(['check', 'security', 'sast'])(
    'R5: %s はドラフトの PR では動かず、main への push では動く',
    (name) => {
      expect(condition(name)).toBe(`!github.event.pull_request.draft && ${notMeta}`);
    },
  );

  it('R1: ci.yml ではミューテーションテストを動かさない（PR の差分はローカル、全体は mutation-full.yml）', () => {
    expect(ci).not.toMatch(/mutator|pnpm mutation/);
  });

  it.each(['protected-files', 'stack-order'])('R5: %s はドラフトの PR では動かない', (name) => {
    expect(condition(name)).toBe(
      "github.event_name == 'pull_request' && !github.event.pull_request.draft",
    );
  });
});

describe('mutation-full.yml（仕様 R2〜R4）', () => {
  const full = readFileSync('.github/workflows/mutation-full.yml', 'utf8');
  const decideJob = full.slice(full.indexOf('\n  decide:\n'), full.indexOf('\n  mutation:\n'));
  const mutationJob = full.slice(full.indexOf('\n  mutation:\n'));

  it('R2: 毎週月曜 3:17 日本時間（日曜 18:17 UTC）に起動する（週の境目の 3:00 より後で、毎時 0 分の混雑を避ける）', () => {
    expect(full).toContain('- cron: "17 18 * * 0"');
  });

  it('R4: 手動でも実行できる', () => {
    expect(full).toMatch(/\n {2}workflow_dispatch:\n/);
  });

  it('R3: decide ジョブは実行の履歴を読む権限だけで判定し、結果を outputs に出す', () => {
    expect(decideJob).toMatch(/permissions:\n\s+contents: read\n\s+actions: read\n/);
    expect(decideJob).toContain(`run: \${{ steps.decide.outputs.run }}`);
    expect(decideJob).toMatch(/\n {6}- name: Decide\n {8}id: decide\n/);
    expect(decideJob).toContain('run: node scripts/should-run-full-mutation.ts');
    expect(decideJob).toContain(`CURRENT_SHA: \${{ github.sha }}`);
  });

  it(`R2・R3: 全体のジョブ（${FULL_JOB_NAME}）は判定が run=true のときだけ、上限 120 分で動く`, () => {
    expect(mutationJob).toContain(`name: ${FULL_JOB_NAME}\n`);
    expect(mutationJob).toContain('needs: decide\n');
    expect(mutationJob).toContain(`if: \${{ needs.decide.outputs.run == 'true' }}\n`);
    expect(mutationJob).toContain('timeout-minutes: 120\n');
  });

  it('全体は mutator の action で動かし、差分に切り替える入力（since など）を渡さない（R8）', () => {
    expect(mutationJob).toMatch(/\n {6}- uses: mizchi\/mutator@[0-9a-f]{40} # v[^\n]*\n {6}- /);
  });

  it('全体の結果（レポート）を artifact に残す', () => {
    expect(mutationJob).toMatch(/\n {10}name: mutation-report\n {10}path: \.mutator\/report\/\n/);
  });

  it('実行中の全体（最長 75 分）をキャンセルせず、定期実行は手動実行と別のグループで待つ（待ち行列から押し出されない）', () => {
    const block = full.slice(full.indexOf('\nconcurrency:\n'), full.indexOf('\njobs:\n'));
    expect(block).toContain(
      `\n  group: mutation-full-\${{ github.event_name }}-\${{ github.ref }}\n  cancel-in-progress: false\n`,
    );
  });
});
