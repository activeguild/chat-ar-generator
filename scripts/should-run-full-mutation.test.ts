// @vitest-environment node
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { decide, run, slotStart, WEEK_MS } from './should-run-full-mutation.ts';

const jst = (iso: string) => Date.parse(`${iso}+09:00`);
const sec = (ms: number) => String(ms / 1000);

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

describe('decide（仕様 R2〜R4）', () => {
  const changed = jst('2026-12-10T12:00:00');

  it.each([
    ['2026-12-21T03:00:00', '2026-12-10T12:00:00'],
    ['2027-01-04T03:00:00', '2026-12-25T12:00:00'],
    ['2026-12-21T09:00:00', '2026-12-10T12:00:00'],
  ])('偶数週（%s）で、前回の枠より後のコミット（%s）があれば動かす', (at, commit) => {
    expect(decide('schedule', jst(at), jst(commit))).toEqual({
      run: true,
      reason: '偶数週で、前回の枠より後に main へのコミットがあるため実行します',
    });
  });

  it.each([['2026-12-14T03:00:00'], ['2026-12-28T03:00:00']])('奇数週（%s）は動かさない', (at) => {
    expect(decide('schedule', jst(at), changed)).toEqual({
      run: false,
      reason: '奇数週なので実行しません（2 週間に 1 回）',
    });
  });

  it('最新のコミットが前回の枠ちょうどなら動かさない', () => {
    expect(decide('schedule', jst('2026-12-21T03:00:00'), jst('2026-12-07T03:00:00'))).toEqual({
      run: false,
      reason: '前回の枠（14 日前）より後に main へのコミットが無いため実行しません',
    });
  });

  it('最新のコミットが前回の枠の 1 秒後なら動かす', () => {
    expect(decide('schedule', jst('2026-12-21T05:00:00'), jst('2026-12-07T03:00:01')).run).toBe(
      true,
    );
  });

  it('手動の実行は、奇数週でも変更が無くても動かす', () => {
    expect(decide('workflow_dispatch', jst('2026-12-14T03:00:00'), 0)).toEqual({
      run: true,
      reason: '手動の実行なので実行します',
    });
  });

  it('想定していないイベントは例外にする', () => {
    expect(() => decide('push', jst('2026-12-21T03:00:00'), changed)).toThrow(
      '想定していないイベントです: push',
    );
  });
});

describe('run', () => {
  const now = () => jst('2026-12-21T03:00:00');

  it('判定を GITHUB_OUTPUT に run=true / false で書き、理由をログに出して 0 を返す', () => {
    const write = vi.fn();
    const log = vi.fn();
    const env = {
      EVENT_NAME: 'schedule',
      LAST_COMMIT_AT: sec(jst('2026-12-10T00:00:00')),
      GITHUB_OUTPUT: '/out',
    };
    expect(run(env, now, write, log)).toBe(0);
    expect(write.mock.calls).toEqual([['/out', 'run=true\n']]);
    expect(log.mock.calls).toEqual([
      ['偶数週で、前回の枠より後に main へのコミットがあるため実行します'],
    ]);
  });

  it('動かさないときは run=false', () => {
    const write = vi.fn();
    const env = {
      EVENT_NAME: 'schedule',
      LAST_COMMIT_AT: sec(jst('2026-12-01T00:00:00')),
      GITHUB_OUTPUT: '/out',
    };
    expect(run(env, now, write, vi.fn())).toBe(0);
    expect(write.mock.calls).toEqual([['/out', 'run=false\n']]);
  });

  it.each([
    ['EVENT_NAME', { LAST_COMMIT_AT: '1', GITHUB_OUTPUT: '/out' }],
    ['LAST_COMMIT_AT', { EVENT_NAME: 'schedule', GITHUB_OUTPUT: '/out' }],
    ['GITHUB_OUTPUT', { EVENT_NAME: 'schedule', LAST_COMMIT_AT: '1' }],
  ])('%s が無ければ、判定せずに 1', (name, env) => {
    const write = vi.fn();
    const log = vi.fn();
    expect(run(env, now, write, log)).toBe(1);
    expect(write).not.toHaveBeenCalled();
    expect(log.mock.calls).toEqual([[`環境変数 ${name} がありません`]]);
  });

  it('LAST_COMMIT_AT が数でなければ、判定せずに 1', () => {
    const write = vi.fn();
    const log = vi.fn();
    const env = { EVENT_NAME: 'schedule', LAST_COMMIT_AT: 'abc', GITHUB_OUTPUT: '/out' };
    expect(run(env, now, write, log)).toBe(1);
    expect(write).not.toHaveBeenCalled();
    expect(log.mock.calls).toEqual([['LAST_COMMIT_AT が数ではありません: abc']]);
  });

  it('想定していないイベントは、判定せずに 1', () => {
    const write = vi.fn();
    const log = vi.fn();
    const env = { EVENT_NAME: 'push', LAST_COMMIT_AT: '1', GITHUB_OUTPUT: '/out' };
    expect(run(env, now, write, log)).toBe(1);
    expect(write).not.toHaveBeenCalled();
    expect(log.mock.calls).toEqual([['判定できませんでした: 想定していないイベントです: push']]);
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

describe('ワークフロー（仕様 R1・R2・R4〜R6）', () => {
  const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
  const full = readFileSync('.github/workflows/mutation-full.yml', 'utf8');
  /** ジョブの見出しから steps の手前まで（if を含む） */
  const job = (name: string) => {
    const start = ci.indexOf(`\n  ${name}:\n`);
    expect(start).toBeGreaterThan(-1);
    return ci.slice(start, ci.indexOf('\n    steps:', start));
  };

  it('R6: Ready にしたとき（ready_for_review）に動く', () => {
    expect(ci).toMatch(/types: \[[^\]]*\bready_for_review\b[^\]]*\]/);
  });

  const jobNames = [...ci.slice(ci.indexOf('\njobs:\n')).matchAll(/^ {2}([a-z-]+):$/gm)].map(
    (match) => match[1] as string,
  );

  it('ci.yml のジョブを全部拾えている（後から足したジョブも R5 の対象になる）', () => {
    expect(jobNames).toEqual([
      'check',
      'mutation',
      'protected-files',
      'stack-order',
      'security',
      'sast',
    ]);
  });

  it.each(jobNames)('R5: %s はドラフトの PR では動かない', (name) => {
    expect(job(name)).toMatch(
      /\n {4}if: \$\{\{[^\n]*!github\.event\.pull_request\.draft[^\n]*\}\}/,
    );
  });

  it('R1: ci.yml の Mutation test は PR だけで動く（main への push では動かない）', () => {
    expect(job('mutation')).toMatch(/\n {4}if: \$\{\{ github\.event_name == 'pull_request' && /);
  });

  it('R2: 全体のミューテーションは毎週月曜 3:00 日本時間（日曜 18:00 UTC）に起動し、判定してから実行する', () => {
    expect(full).toContain('- cron: "0 18 * * 0"');
    expect(full).toContain('node scripts/should-run-full-mutation.ts');
    expect(full).toContain(`if: \${{ steps.decide.outputs.run == 'true' }}`);
    expect(full).toContain('run: pnpm mutation');
  });

  it('R4: 手動でも実行できる', () => {
    expect(full).toMatch(/\n {2}workflow_dispatch:/);
  });
});
