// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  appendRecord,
  judge,
  type RunRecord,
  readRecords,
  treeFingerprint,
} from './verification-record.ts';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'verification-record-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, stdio: 'pipe' });
function initRepo() {
  git('init', '-q');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 't');
  writeFileSync(join(dir, '.gitignore'), 'ignored/\n');
  writeFileSync(join(dir, 'a.ts'), 'a');
  git('add', '.');
  git('commit', '-q', '-m', 'init');
}

const record = (overrides: Partial<RunRecord> = {}): RunRecord => ({
  script: 'lint',
  command: 'pnpm run lint',
  startedAt: '2026-01-01T00:00:00.000Z',
  completedAt: '2026-01-01T00:00:01.000Z',
  exitCode: 0,
  status: 'passed',
  treeHash: 'h1',
  ...overrides,
});

describe('treeFingerprint', () => {
  it('同じ内容なら同じ、1 バイト変われば変わる', () => {
    initRepo();
    const first = treeFingerprint(dir);
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(treeFingerprint(dir)).toBe(first);

    writeFileSync(join(dir, 'a.ts'), 'b');
    expect(treeFingerprint(dir)).not.toBe(first);
  });

  it('未追跡のファイルの追加も指紋を変え、gitignore されたファイルは変えない', () => {
    initRepo();
    const first = treeFingerprint(dir);

    mkdirSync(join(dir, 'ignored'));
    writeFileSync(join(dir, 'ignored', 'x'), 'x');
    expect(treeFingerprint(dir)).toBe(first);

    writeFileSync(join(dir, 'new.ts'), 'x');
    expect(treeFingerprint(dir)).not.toBe(first);
  });

  it('内容が同じでパスが違えば指紋も違う（ファイルの付け替えを見分ける）', () => {
    initRepo();
    writeFileSync(join(dir, 'b.ts'), '');
    const first = treeFingerprint(dir);
    rmSync(join(dir, 'b.ts'));
    writeFileSync(join(dir, 'c.ts'), '');
    expect(treeFingerprint(dir)).not.toBe(first);
  });

  // アルゴリズムを仕様として固定する: パス昇順に「パス NUL 内容 NUL」を連ねた sha256。読めないファイルは内容の代わりに <unreadable>
  it('指紋は、パス昇順のパスと内容（読めなければ <unreadable>）から作った sha256 と一致する', () => {
    initRepo();
    writeFileSync(join(dir, 'b.ts'), 'bb');
    git('add', 'b.ts');
    writeFileSync(join(dir, '0-untracked.ts'), 'u');
    rmSync(join(dir, 'b.ts'));

    const expected = createHash('sha256');
    expected.update('.gitignore\0ignored/\n\0');
    expected.update('0-untracked.ts\0u\0');
    expected.update('a.ts\0a\0');
    expected.update('b.ts\0<unreadable>\0');

    expect(treeFingerprint(dir)).toBe(expected.digest('hex'));
  });

  it('追跡しているファイルを消しても例外にせず、指紋は変わる', () => {
    initRepo();
    const first = treeFingerprint(dir);
    rmSync(join(dir, 'a.ts'));
    expect(treeFingerprint(dir)).not.toBe(first);
  });

  it('git のリポジトリでなければ例外（指紋が取れない＝未検証）', () => {
    expect(() => treeFingerprint(dir)).toThrow();
  });
});

describe('appendRecord / readRecords', () => {
  it('記録が無ければ空', () => {
    expect(readRecords(dir)).toEqual([]);
  });

  it('追記した順に読める', () => {
    appendRecord(dir, record({ script: 'lint' }));
    appendRecord(dir, record({ script: 'typecheck', exitCode: 1, status: 'failed' }));

    expect(readRecords(dir).map((r) => [r.script, r.status])).toEqual([
      ['lint', 'passed'],
      ['typecheck', 'failed'],
    ]);
    expect(readFileSync(join(dir, '.claude/verification/runs.jsonl'), 'utf8').endsWith('\n')).toBe(
      true,
    );
  });

  it('空行は読み飛ばす', () => {
    appendRecord(dir, record());
    writeFileSync(
      join(dir, '.claude/verification/runs.jsonl'),
      `\n  \n${JSON.stringify(record())}\n\n`,
    );
    expect(readRecords(dir)).toHaveLength(1);
  });

  it('読み取りの失敗（ENOENT 以外）は例外にする', () => {
    mkdirSync(join(dir, '.claude/verification/runs.jsonl'), { recursive: true });
    expect(() => readRecords(dir)).toThrow('EISDIR');
  });

  it('JSON として読めない行は、何件目かを示して例外にする', () => {
    appendRecord(dir, record());
    writeFileSync(
      join(dir, '.claude/verification/runs.jsonl'),
      `${JSON.stringify(record())}\nnot json\n`,
    );
    expect(() => readRecords(dir)).toThrow('検証の記録の 2 件目を JSON として読めません');
  });

  it.each([
    ['オブジェクトでない', 'null'],
    ['配列', '[]'],
    ['script が無い', JSON.stringify({ ...record(), script: undefined })],
    ['command が文字列でない', JSON.stringify({ ...record(), command: 1 })],
    ['startedAt が文字列でない', JSON.stringify({ ...record(), startedAt: 1 })],
    ['completedAt が文字列でない', JSON.stringify({ ...record(), completedAt: 1 })],
    ['exitCode が数でも null でもない', JSON.stringify({ ...record(), exitCode: '0' })],
    ['status が未知', JSON.stringify({ ...record(), status: 'ok' })],
    ['treeHash が文字列でも null でもない', JSON.stringify({ ...record(), treeHash: 1 })],
  ])('形が正しくない行（%s）は例外にする', (_, line) => {
    mkdirSync(join(dir, '.claude/verification'), { recursive: true });
    writeFileSync(join(dir, '.claude/verification/runs.jsonl'), `${line}\n`);
    expect(() => readRecords(dir)).toThrow('検証の記録の 1 件目の形が正しくありません');
  });

  it.each(['passed', 'failed', 'timeout', 'error'] as const)(
    'status が %s の記録は読める',
    (status) => {
      appendRecord(dir, record({ status }));
      expect(readRecords(dir)).toHaveLength(1);
    },
  );

  it('exitCode と treeHash が null の記録は読める', () => {
    appendRecord(dir, record({ exitCode: null, status: 'error', treeHash: null }));
    expect(readRecords(dir)[0]).toMatchObject({ exitCode: null, treeHash: null });
  });
});

describe('judge', () => {
  it('同じ指紋で passed かつ終了コード 0 なら成功', () => {
    expect(judge([record()], 'lint', 'h1')).toEqual({ ok: true });
  });

  it('記録が無ければ never', () => {
    expect(judge([], 'lint', 'h1')).toEqual({ ok: false, reason: 'never' });
  });

  it('別のスクリプトの記録は数えない', () => {
    expect(judge([record({ script: 'typecheck' })], 'lint', 'h1')).toEqual({
      ok: false,
      reason: 'never',
    });
  });

  it('成功した後にファイルが変わっていれば stale（直近の結果つき）', () => {
    expect(judge([record({ treeHash: 'old' })], 'lint', 'h1')).toEqual({
      ok: false,
      reason: 'stale',
      lastStatus: 'passed',
    });
  });

  it('現在の指紋の最新の結果で判定する（失敗の後の成功は成功、成功の後の失敗は失敗）', () => {
    const failed = record({ status: 'failed', exitCode: 1 });
    expect(judge([failed, record()], 'lint', 'h1')).toEqual({ ok: true });
    expect(judge([record(), failed], 'lint', 'h1')).toEqual({
      ok: false,
      reason: 'failed',
      exitCode: 1,
    });
  });

  it('古い指紋の成功は、現在の指紋の失敗を覆さない', () => {
    expect(
      judge([record(), record({ treeHash: 'h2', status: 'failed', exitCode: 2 })], 'lint', 'h2'),
    ).toEqual({ ok: false, reason: 'failed', exitCode: 2 });
  });

  it.each(['timeout', 'error'] as const)('%s はそのまま理由にする', (status) => {
    expect(judge([record({ status, exitCode: null })], 'lint', 'h1')).toEqual({
      ok: false,
      reason: status,
    });
  });

  it('passed でも終了コードが 0 でなければ（改ざん・不整合）error 扱い', () => {
    expect(judge([record({ exitCode: 1 })], 'lint', 'h1')).toEqual({ ok: false, reason: 'error' });
    expect(judge([record({ exitCode: null })], 'lint', 'h1')).toEqual({
      ok: false,
      reason: 'error',
    });
  });

  it('status が failed なら、終了コードが 0 でも成功にしない', () => {
    expect(judge([record({ status: 'failed', exitCode: 0 })], 'lint', 'h1')).toEqual({
      ok: false,
      reason: 'failed',
      exitCode: 0,
    });
  });

  it('指紋が null の記録は、どの指紋とも一致しない', () => {
    expect(judge([record({ treeHash: null })], 'lint', 'h1')).toMatchObject({ reason: 'stale' });
  });
});
