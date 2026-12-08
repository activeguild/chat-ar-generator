// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findRawColors, main, TOKENS_FILE } from './check-design-tokens.ts';

describe('check-design-tokens', () => {
  describe('findRawColors（SCSS）', () => {
    it.each([
      '.x { color: #fff; }',
      '.x { color: #FF0000; }',
      '.x { color: #ff000080; }',
      '.x { border: 1px solid rgb(1, 2, 3); }',
      '.x { background: rgba( 0, 0, 0, 0.5); }',
      '.x { color: hsl(120 50% 50%); }',
      '.x { color: hsla(120, 50%, 50%, 1); }',
      '.x { color: red; }',
      '.x { background: white; }',
      '.x { background-color: black }',
      '.x { border: 1px solid gray; }',
      '.x { border-top-color: grey; }',
      '.x { outline: 1px solid blue; }',
      '.x { fill: green; }',
      '.x { stroke: navy; }',
      '.x { box-shadow: 0 0 1px silver; }',
      '.x { text-shadow: 0 0 1px gold; }',
      '.x { color: #fff; } // 白',
    ])('%s を検出する', (line) => {
      expect(findRawColors('app/a.module.scss', line)).toEqual([
        { file: 'app/a.module.scss', line: 1, text: line },
      ]);
    });

    it.each([
      '.x { color: $color-red-700; }',
      '.x { background: $color-white; border: 1px solid $color-gray-200; }',
      '.x { color: rgba($color-black, 0.3); }',
      '.x { background: transparent; color: inherit; }',
      '.x { white-space: nowrap; }',
      '.red { margin: 0; }',
      '.x { margin: 0; // color: #fff',
      '.x { margin: 0; } // a // color: red;',
      '// .x { color: red; }',
      '.x { grid-area: gold; }',
      '.x { color: var(--red-ish); }',
      '.x { color: rgb($r, $g, $b); }',
      '.x { content: "#"; }',
      '.x { background: darkred-token; }',
    ])('%s は検出しない', (line) => {
      expect(findRawColors('app/a.module.scss', line)).toEqual([]);
    });

    it('行番号は 1 始まりで、複数の違反をすべて返す', () => {
      const content = ['.a {', '  color: #fff;', '}', '.b {', '    background: red;', '}'].join(
        '\n',
      );

      expect(findRawColors('app/a.scss', content)).toEqual([
        { file: 'app/a.scss', line: 2, text: 'color: #fff;' },
        { file: 'app/a.scss', line: 5, text: 'background: red;' },
      ]);
    });

    it('トークン定義ファイルだけは生値を書いてよい', () => {
      expect(TOKENS_FILE).toBe('styles/_variables.scss');
      expect(findRawColors(TOKENS_FILE, '$color-white: #fff;')).toEqual([]);
      expect(findRawColors(`x/${TOKENS_FILE}`, '$color-white: #fff;')).toHaveLength(1);
    });
  });

  describe('findRawColors（TSX）', () => {
    it.each([
      "const style = { color: '#fff' };",
      'const style = { color: "#ffff" };',
      'const style = { color: `#ff0000` };',
      "const style = { color: '#FF000080' };",
    ])('%s を検出する', (line) => {
      expect(findRawColors('app/A.tsx', line)).toEqual([
        { file: 'app/A.tsx', line: 1, text: line },
      ]);
    });

    it.each([
      "document.querySelector('#root');",
      "const anchor = '#added';",
      "const anchor = '#ab';",
      "const anchor = '#abcdefabc';",
      "const anchor = '#abcdefa';",
      'const hex = #fff;',
      "const text = 'x#fff';",
      "const text = '#fffx';",
    ])('%s は検出しない', (line) => {
      expect(findRawColors('app/A.tsx', line)).toEqual([]);
    });

    it('テストファイルは対象外', () => {
      expect(findRawColors('app/A.test.tsx', "expect(color).toBe('#fff');")).toEqual([]);
    });
  });

  it('SCSS / TSX 以外のファイルは対象外', () => {
    expect(findRawColors('app/a.ts', "const color = '#fff';")).toEqual([]);
    expect(findRawColors('app/a.css', '.x { color: #fff; }')).toEqual([]);
    expect(findRawColors('app/scss', '.x { color: #fff; }')).toEqual([]);
    expect(findRawColors('app/tsx', "'#fff'")).toEqual([]);
  });

  describe('main', () => {
    let root = '';

    afterEach(() => {
      rmSync(root, { recursive: true, force: true });
    });

    function project(files: Record<string, string>) {
      root = mkdtempSync(join(tmpdir(), 'design-tokens-'));
      for (const [file, content] of Object.entries(files)) {
        mkdirSync(join(root, file, '..'), { recursive: true });
        writeFileSync(join(root, file), content);
      }
      return root;
    }

    it('違反が無ければ 0 を返し、何も出さない', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      project({
        [TOKENS_FILE]: '$color-white: #fff;',
        'app/page.module.scss': '.x { color: $color-white; }',
        'app/page.tsx': 'export const App = () => null;',
      });

      expect(main(root)).toBe(0);
      expect(consoleError).not.toHaveBeenCalled();
    });

    it('深い階層まで検査し、違反ごとに場所と直し方を出して 1 を返す', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      project({
        'components/Button/Button.module.scss': '.x {\n  color: #fff;\n}',
        'app/page.tsx': "const style = { color: '#000' };",
      });

      expect(main(root)).toBe(1);
      expect(consoleError).toHaveBeenCalledTimes(2);
      expect(consoleError).toHaveBeenCalledWith(
        `${root}/components/Button/Button.module.scss:2: 色の生値は ${root}/styles/_variables.scss のトークンを使ってください: color: #fff;`,
      );
      expect(consoleError).toHaveBeenCalledWith(
        `${root}/app/page.tsx:1: 色の生値は ${root}/styles/_variables.scss のトークンを使ってください: const style = { color: '#000' };`,
      );
    });

    it('コマンドとして読み込むと src を検査して終了コードを設定する', async () => {
      process.exitCode = undefined;
      vi.resetModules();

      await import('./check-design-tokens.ts');

      expect(process.exitCode).toBe(0);
      process.exitCode = undefined;
    });
  });
});
