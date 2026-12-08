// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findSuppressions, main, ROOTS } from './check-suppressions.ts';

const COVERAGE = 'カバレッジの除外コメントは禁止です。テストを書いてください';
const MUTATION =
  'ミューテーションテストの無効化コメントは禁止です。テストを足すか、等価なら mutator accept を使ってください';
const TYPES = '型チェックの無効化コメントは禁止です。型を直してください';
const ISSUE = 'Issue 番号はコミットメッセージと PR に書き、コードのコメントには残しません';

describe('check-suppressions', () => {
  it('検査対象はアプリ本体と開発用コード', () => {
    expect(ROOTS).toEqual(['src', 'scripts', 'mutators', '.claude/hooks']);
  });

  describe('findSuppressions', () => {
    it.each([
      ['/* v8 ignore next */', COVERAGE],
      ['/* v8  ignore start */', COVERAGE],
      ['/* c8 ignore next 3 */', COVERAGE],
      ['// istanbul ignore next', COVERAGE],
      ['// mutator-disable-next-line StringLiteral: 面倒', MUTATION],
      ['// Stryker disable all', MUTATION],
      ['// Stryker  disable next-line all', MUTATION],
      ['// @ts-expect-error 型が合わない', TYPES],
      ['// @ts-nocheck', TYPES],
      ['// Fix #123: ボタンの色を修正', ISSUE],
      ['// fixes #1', ISSUE],
      ['// fixed #12', ISSUE],
      ['// See #1234', ISSUE],
      ['/* closes #5 */', ISSUE],
      ['// close #5', ISSUE],
      ['// closed #5', ISSUE],
      [' * refs #77', ISSUE],
      ['// ref #77', ISSUE],
      ['const a = 1; // 経緯は see  #9', ISSUE],
    ])('%s を検出する', (line, reason) => {
      expect(findSuppressions('src/a.ts', line)).toEqual([{ file: 'src/a.ts', line: 1, reason }]);
    });

    it.each([
      'const ignore = v8;',
      '// v8 が ignore する',
      '// av8 ignore',
      '// v8 ignored',
      '// mutator-disabled',
      '// xmutator-disable',
      '// Strykerdisable',
      '// Stryker disabled',
      '// @ts-expect-errors',
      '// @ts-nocheckx',
      "document.querySelector('#123');",
      "const text = 'see #123';",
      '// 色は #123 ではなくトークンを使う',
      '// see 123',
      '// prefix #123',
      '// seesaw #1',
      '// see #abc',
    ])('%s は検出しない', (line) => {
      expect(findSuppressions('src/a.ts', line)).toEqual([]);
    });

    it('行番号は 1 始まりで、1行に複数の違反があればすべて返す', () => {
      const content = ['const a = 1;', '/* v8 ignore next */ // see #1', 'const b = 2;'].join('\n');

      expect(findSuppressions('src/a.tsx', content)).toEqual([
        { file: 'src/a.tsx', line: 2, reason: COVERAGE },
        { file: 'src/a.tsx', line: 2, reason: ISSUE },
      ]);
    });

    it.each(['src/a.ts', 'src/a.tsx', 'src/a.module.scss'])('%s は対象', (file) => {
      expect(findSuppressions(file, '/* v8 ignore next */')).toHaveLength(1);
    });

    it.each([
      'src/a.test.ts',
      'src/a.test.tsx',
      'src/a.md',
      'src/a.json',
      'src/ts',
      'src/a.tsx.snap',
      'src/a.scss.bak',
      'src/ats',
    ])('%s は対象外', (file) => {
      expect(findSuppressions(file, '/* v8 ignore next */')).toEqual([]);
    });

    it('.test. を名前に含むだけのソースは対象', () => {
      expect(findSuppressions('src/a.test.helper.ts', '/* v8 ignore next */')).toHaveLength(1);
      expect(findSuppressions('src/atestxts.ts', '/* v8 ignore next */')).toHaveLength(1);
      // .test.ts で終わらないものはテストではない
      expect(findSuppressions('src/a.test.tsx.scss', '/* v8 ignore next */')).toHaveLength(1);
    });
  });

  describe('main', () => {
    let root = '';

    afterEach(() => {
      rmSync(root, { recursive: true, force: true });
    });

    function project(files: Record<string, string>) {
      root = mkdtempSync(join(tmpdir(), 'suppressions-'));
      for (const [file, content] of Object.entries(files)) {
        mkdirSync(join(root, file, '..'), { recursive: true });
        writeFileSync(join(root, file), content);
      }
      return root;
    }

    it('違反が無ければ 0 を返し、何も出さない', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      project({ 'a/x.ts': 'export const a = 1;', 'b/y.ts': '// 普通のコメント' });

      expect(main([join(root, 'a'), join(root, 'b')])).toBe(0);
      expect(consoleError).not.toHaveBeenCalled();
    });

    it('複数のルートを深い階層まで検査し、違反ごとに場所と理由を出して 1 を返す', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      project({
        'a/deep/er/x.ts': 'const a = 1;\n/* v8 ignore next */',
        'b/y.tsx': '// @ts-nocheck',
      });

      expect(main([join(root, 'a'), join(root, 'b')])).toBe(1);
      expect(consoleError).toHaveBeenCalledTimes(2);
      expect(consoleError).toHaveBeenCalledWith(`${join(root, 'a/deep/er/x.ts')}:2: ${COVERAGE}`);
      expect(consoleError).toHaveBeenCalledWith(`${join(root, 'b/y.tsx')}:1: ${TYPES}`);
    });

    it('コマンドとして読み込むとリポジトリを検査して終了コードを設定する', async () => {
      process.exitCode = undefined;
      vi.resetModules();

      await import('./check-suppressions.ts');

      expect(process.exitCode).toBe(0);
      process.exitCode = undefined;
    });
  });
});
