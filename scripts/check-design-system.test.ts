// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  findComponentGaps,
  findOwnParts,
  findRawSizes,
  findTokenGaps,
  main,
} from './check-design-system.ts';

const SCSS = 'src/components/A/A.module.scss';
const reasons = (found: { reason: string }[]) => found.map(({ reason }) => reason);

describe('check-design-system', () => {
  describe('findRawSizes', () => {
    it.each([
      'font-size: 13px;',
      'font-size: rem(13px);',
      'font-size: 0.9em;',
      'font-size: small;',
      'font-size: rem($spacing-md);',
      'font: 700 13px sans-serif;',
      'font-weight: 600;',
      'font-weight: bold;',
      'line-height: 1.4;',
      'border-radius: 6px;',
      'border-radius: rem($spacing-xs);',
      'border-radius: rem($radius-card) 6px;',
      'border-radius: rem($radius-card + 2px);',
      'border-top-left-radius: 6px;',
      'z-index: 5;',
      'z-index: $spacing-xs;',
      'padding: 6px;',
      'padding: 0 rem(6px);',
      'padding-left: 0.5rem;',
      'margin: -4px;',
      'margin-block: 1em;',
      'gap: rem(10px);',
      'row-gap: 10px;',
      'padding: 6pt;',
      'padding: 6PX;',
      'margin: 1vw;',
      'padding: rem($radius-card);',
      'font-size: #{rem(13px)};',
      'font-size: max(rem($font-size-sm), 13px);',
      'font-weight: 600 !important;',
      'padding: var(--gap, 6px);',
      'font-size: var(--fs, 13px);',
      'padding: env(safe-area-inset-bottom, 20px);',
      'padding: calc(6px + #{rem($spacing-md)});',
      'border-radius: rem($radius-tile) 6px 0 0;',
    ])('%s を検出する', (declaration) => {
      expect(findRawSizes(SCSS, `.x {\n  ${declaration}\n}`)).toEqual([
        {
          file: SCSS,
          line: 2,
          reason: expect.stringContaining(declaration.slice(0, -1)),
        },
      ]);
    });

    it.each([
      'font-size: rem($font-size-sm);',
      'font: inherit;',
      'font-weight: $font-weight-bold;',
      'line-height: $line-height-base;',
      'border-radius: rem($radius-card);',
      'border-radius: rem($radius-tile) rem($radius-tile) rem($radius-button);',
      'border-radius: rem($radius-composer + $size-composer-frame);',
      'border-radius: 0;',
      'border-radius: rem($radius-tile) rem($radius-tile) 0 0;',
      'border-radius: #{rem($radius-card)};',
      'border-radius: max(rem($radius-card), rem($radius-tile));',
      'font-size: rem($font-size-sm) !important;',
      'font-size: v.rem(v.$font-size-sm);',
      'font-size: rem(design-tokens.$font-size-sm);',
      'border-radius: math.max($radius-card, $radius-tile);',
      'padding: calc(#{rem($spacing-md)} + env(safe-area-inset-bottom));',
      'margin: 0 0 0 -100%;',
      'padding: var(--gap);',
      'padding: var(--gap-#{$i});',
      'padding: var(--#{fn($p, 1)}-gap, rem($spacing-sm));',
      'padding: env(viewport-segment-left 1 0);',
      'padding: calc(#{rem($spacing-md)} + env(safe-area-inset-bottom, 0px));',
      'padding: var(--gap, rem($spacing-sm));',
      'padding: calc(100% - #{rem($spacing-md)});',
      'border-radius: 50%;',
      'border-radius: inherit;',
      'z-index: $z-overlay;',
      'padding: 0 rem($spacing-md);',
      'margin: rem(-$spacing-xs);',
      'margin: 0 auto;',
      'gap: 0 rem($spacing-md);',
      'width: 30px;',
      'border: 1px solid $color-gray-200;',
      '--padding: 6px;',
      '// padding: 6px;',
      '/* padding: 6px; */',
    ])('%s は検出しない', (declaration) => {
      expect(findRawSizes(SCSS, `.x {\n  ${declaration}\n}`)).toEqual([]);
    });

    it('複数行の値も、コメントを挟んでも、宣言の行を返す', () => {
      const content = '/* 説明\n続き */\n.x {\n  // 余白\n  padding:\n    0\n    6px;\n}';
      expect(findRawSizes(SCSS, content)).toEqual([
        { file: SCSS, line: 5, reason: expect.stringContaining('padding: 0 6px') },
      ]);
    });

    it('URL の // を、コメントと間違えない', () => {
      expect(findRawSizes(SCSS, '.x { background: url(//a.b/c.png); padding: 6px; }')).toHaveLength(
        1,
      );
      expect(
        findRawSizes(SCSS, '.x { background: url(https://a.b/c.png); padding: 6px; }'),
      ).toHaveLength(1);
    });

    it('末尾にセミコロンが無い宣言も見る', () => {
      expect(findRawSizes(SCSS, '.x { z-index: 3 }')).toHaveLength(1);
    });
  });

  describe('findOwnParts', () => {
    it('一覧に無いファイルの button と、手書きの svg を検出する', () => {
      const content = 'const a = (\n  <button type="button">\n    <svg viewBox="0 0 1 1" />\n';
      expect(findOwnParts('src/a.tsx', content, [])).toEqual([
        { file: 'src/a.tsx', line: 2, reason: expect.stringContaining('<button>') },
        { file: 'src/a.tsx', line: 3, reason: expect.stringContaining('lucide-react') },
      ]);
    });

    it('一覧にあるファイルの button は検出しない', () => {
      expect(findOwnParts('src/a.tsx', '<button\n  type="button"\n>', ['src/a.tsx'])).toEqual([]);
    });

    it('一覧にあるのに button が無くなったファイルは、一覧から外すように出す', () => {
      expect(findOwnParts('src/a.tsx', '<Button>', ['src/a.tsx'])).toEqual([
        { file: 'src/a.tsx', line: 1, reason: expect.stringContaining('外してください') },
      ]);
    });

    it('名前が似た部品は検出しない', () => {
      expect(findOwnParts('src/a.tsx', '<Button /><ButtonLink /><buttonish />', [])).toEqual([]);
    });
  });

  describe('findTokenGaps', () => {
    it('design.md に無いトークンと、定義の無いトークンを両方出す', () => {
      const scss = '$color-a: #fff;\n$color-b: #000;\n@function rem($px) {\n  @return $px;\n}\n';
      expect(findTokenGaps(scss, '`$color-a` と\n`$color-c`')).toEqual([
        {
          file: 'src/styles/_variables.scss',
          line: 2,
          reason: expect.stringContaining('$color-b'),
        },
        { file: 'design.md', line: 2, reason: expect.stringContaining('$color-c') },
      ]);
    });

    it('名前の途中までの一致では、載っていることにしない', () => {
      expect(
        reasons(findTokenGaps('$size-icon: 1px;\n$size-icon-button: 2px;', '`$size-icon-button`')),
      ).toEqual([expect.stringContaining('$size-icon ')]);
    });
  });

  describe('findComponentGaps', () => {
    const design = (rows: string) =>
      `# d\n\n| \`Other\` | 5 章 |\n\n## 6. コンポーネント\n\n| 部品 | 役割 |\n| --- | --- |\n${rows}\n## 7. 次\n\n| \`After\` | x |\n`;

    it('design.md の 6 章に無い部品と、フォルダの無い部品を両方出す', () => {
      expect(findComponentGaps(['A', 'B'], design('| `A` | x |\n| `C` | x |\n'))).toEqual([
        { file: 'design.md', line: 5, reason: expect.stringContaining('src/components/B') },
        { file: 'design.md', line: 10, reason: expect.stringContaining('src/components/C') },
      ]);
    });

    it('そろっていれば何も出さない', () => {
      expect(findComponentGaps(['A'], design('| `A` | x |\n'))).toEqual([]);
    });

    it('6 章が無ければ、すべての部品を足りないものとして出す', () => {
      expect(findComponentGaps(['A'], '# d\n')).toEqual([
        { file: 'design.md', line: 1, reason: expect.stringContaining('src/components/A') },
      ]);
    });
  });

  describe('main', () => {
    let root = '';

    afterEach(() => {
      rmSync(root, { recursive: true, force: true });
    });

    function project(files: Record<string, string>) {
      root = mkdtempSync(join(tmpdir(), 'design-system-'));
      for (const [file, content] of Object.entries(files)) {
        mkdirSync(dirname(join(root, file)), { recursive: true });
        writeFileSync(join(root, file), content);
      }
    }

    const FILES = {
      'design.md': '`$z-local`\n\n## 6. コンポーネント\n\n| `Button` | x |\n',
      'src/styles/_variables.scss': '$z-local: 1;',
      'src/styles/_mixins.scss': '.x { z-index: $z-local; }',
      'src/components/Button/Button.tsx': '<button type="button" />',
      'src/components/Button/Button.test.tsx': '<svg />',
    };

    it('違反が無ければ 0 を返し、何も出さない', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      project(FILES);
      expect(main(root, ['src/components/Button/Button.tsx'])).toBe(0);
      expect(consoleError).not.toHaveBeenCalled();
    });

    it('違反ごとに場所と直し方を出して 1 を返す', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      project({
        ...FILES,
        'src/app/page.module.scss': '.x { z-index: 3; }',
        'src/components/New/New.tsx': '<button />',
      });
      expect(main(root, ['src/components/Button/Button.tsx', 'src/gone.tsx'])).toBe(1);
      const lines = consoleError.mock.calls.map(([line]) => line);
      expect(lines).toHaveLength(4);
      expect(lines).toEqual(
        expect.arrayContaining([
          expect.stringMatching(/^src\/app\/page\.module\.scss:1: .*z-index: 3/),
          expect.stringMatching(/^src\/components\/New\/New\.tsx:1: .*<button>/),
          expect.stringMatching(/^src\/gone\.tsx:1: .*外してください/),
          expect.stringMatching(/^design\.md:3: .*src\/components\/New/),
        ]),
      );
    });

    it('コマンドとして読み込むと、このリポジトリを検査して終了コードを設定する', async () => {
      process.exitCode = undefined;
      vi.resetModules();
      await import('./check-design-system.ts');
      expect(process.exitCode).toBe(0);
      process.exitCode = undefined;
    });
  });
});
