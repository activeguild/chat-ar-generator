// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEPENDABOT_CONFIGS, findProblems, hasReviewDate, main } from './check-dependabot.ts';

const missing = (name: string) =>
  `ignore の「${name}」の直前に、理由と見直し日のコメント（# 見直し: YYYY-MM-DD）がありません`;

function config(ignore: string): string {
  return [
    'version: 2',
    'updates:',
    '  - package-ecosystem: npm',
    '    directory: /',
    '    ignore:',
    ignore,
    '    schedule:',
    '      interval: weekly',
    '',
  ].join('\n');
}

const lineOf = (text: string, needle: string) =>
  text.split('\n').findIndex((line) => line.includes(needle)) + 1;

const violation = (text: string, needle: string, name: string) => ({
  file: 'd.yml',
  line: lineOf(text, needle),
  reason: missing(name),
});

describe('check-dependabot', () => {
  it('検査対象は .github/dependabot.yml と .github/dependabot.yaml', () => {
    expect(DEPENDABOT_CONFIGS).toEqual(['.github/dependabot.yml', '.github/dependabot.yaml']);
  });

  describe('hasReviewDate', () => {
    it.each([
      ['見直し: 2027-02-20', true],
      ['React 20 は未対応。見直し: 2027-02-20。理由', true],
      ['見直し: 2028-02-29', true],
      ['見直し: 2027-12-31', true],
      ['見直し: 2027-01-01', true],
      ['見直し: 2027-02-29', false],
      ['見直し: 2027-13-01', false],
      ['見直し: 2027-00-10', false],
      ['見直し: 2027-04-31', false],
      ['見直し: 2027-04-00', false],
      ['見直し: 2027-02-201', false],
      ['見直し: 2027-2-20', false],
      ['見直し:2027-02-20', false],
      ['見直し 2027-02-20', false],
      ['2027-02-20', false],
      ['', false],
    ])('「%s」→ %s', (comment, expected) => {
      expect(hasReviewDate(comment)).toBe(expected);
    });
  });

  it('コメントが無い（undefined・null）なら false', () => {
    expect(hasReviewDate(undefined)).toBe(false);
    expect(hasReviewDate(null)).toBe(false);
  });

  describe('findProblems', () => {
    it('ignore が無ければ問題なし', () => {
      expect(findProblems('d.yml', 'version: 2\nupdates:\n  - package-ecosystem: npm\n')).toEqual(
        [],
      );
    });

    it('updates が無い・列でない・項目が対応表でなくても問題なし', () => {
      expect(findProblems('d.yml', 'version: 2\n')).toEqual([]);
      expect(findProblems('d.yml', 'updates: none\n')).toEqual([]);
      expect(findProblems('d.yml', 'updates:\n  - npm\n')).toEqual([]);
      expect(findProblems('d.yml', 'updates:\n  - ignore: none\n')).toEqual([]);
    });

    it('最初の項目の直前のコメントに見直し日があれば問題なし', () => {
      const text = config(
        [
          '      # React 20 は Testing Library が未対応。見直し: 2027-02-20',
          '      - dependency-name: react',
          '        update-types: ["version-update:semver-major"]',
        ].join('\n'),
      );
      expect(findProblems('d.yml', text)).toEqual([]);
    });

    it('2 つ目以降の項目も、直前のコメントで判定する', () => {
      const text = config(
        [
          '      # 見直し: 2027-02-20',
          '      - dependency-name: react',
          '        update-types: ["version-update:semver-major"]',
          '      # Vite 9 は未対応。見直し: 2027-03-01',
          '      - dependency-name: vite',
        ].join('\n'),
      );
      expect(findProblems('d.yml', text)).toEqual([]);
    });

    it('見直し日は複数行のコメントのどこにあってもよい', () => {
      const text = config(
        [
          '      # 見直し: 2027-02-20',
          '      # React 20 は Testing Library が未対応',
          '      - dependency-name: react',
        ].join('\n'),
      );
      expect(findProblems('d.yml', text)).toEqual([]);
    });

    it('コメントが無ければ、その項目の行で報告する', () => {
      const text = config('      - dependency-name: react');
      expect(findProblems('d.yml', text)).toEqual([violation(text, 'react', 'react')]);
    });

    it('見直し日の無いコメントなら報告する', () => {
      const text = config('      # React 20 は未対応\n      - dependency-name: react');
      expect(findProblems('d.yml', text)).toEqual([violation(text, '- dependency-name', 'react')]);
    });

    it('前の項目のコメントは、次の項目のコメントと見なさない', () => {
      const text = config(
        [
          '      # 見直し: 2027-02-20',
          '      - dependency-name: react',
          '        update-types: ["version-update:semver-major"]',
          '      - dependency-name: vite',
        ].join('\n'),
      );
      expect(findProblems('d.yml', text)).toEqual([violation(text, 'vite', 'vite')]);
    });

    it('2 つ目の項目のコメントは、最初の項目のコメントと見なさない', () => {
      const text = config(
        [
          '      - dependency-name: react',
          '      # 見直し: 2027-02-20',
          '      - dependency-name: vite',
        ].join('\n'),
      );
      expect(findProblems('d.yml', text)).toEqual([violation(text, 'react', 'react')]);
    });

    it('字下げしない列の項目も検査する', () => {
      const text = [
        'updates:',
        '  - package-ecosystem: npm',
        '    ignore:',
        '    - dependency-name: react',
        '    # 見直し: 2027-02-20',
        '    - dependency-name: vite',
      ].join('\n');
      expect(findProblems('d.yml', text)).toEqual([violation(text, 'react', 'react')]);
    });

    it('dependency-name が項目の最初のキーでなくても検査する', () => {
      const text = config('      - versions: ["20.x"]\n        dependency-name: react');
      expect(findProblems('d.yml', text)).toEqual([violation(text, 'versions', 'react')]);
    });

    it('フロー形式の ignore は、コメントを書けないので報告する', () => {
      const text = 'updates:\n  - package-ecosystem: npm\n    ignore: [{dependency-name: react}]\n';
      expect(findProblems('d.yml', text)).toEqual([violation(text, 'react', 'react')]);
    });

    it('dependency-name の無い項目・対応表でない項目は「(名前なし)」で報告する', () => {
      const text = config('      - versions: ["20.x"]\n      - react');
      expect(findProblems('d.yml', text)).toEqual([
        violation(text, 'versions', '(名前なし)'),
        violation(text, '- react', '(名前なし)'),
      ]);
    });

    it('ignore の外（allow など）の dependency-name は検査しない', () => {
      const text = [
        'updates:',
        '  - package-ecosystem: npm',
        '    allow:',
        '      - dependency-name: react',
      ].join('\n');
      expect(findProblems('d.yml', text)).toEqual([]);
    });

    it('複数の ecosystem の ignore をすべて検査する', () => {
      const text = [
        'updates:',
        '  - package-ecosystem: npm',
        '    ignore:',
        '      - dependency-name: react',
        '  - package-ecosystem: github-actions',
        '    ignore:',
        '      - dependency-name: actions/checkout',
      ].join('\n');
      expect(findProblems('d.yml', text)).toEqual([
        { file: 'd.yml', line: 4, reason: missing('react') },
        { file: 'd.yml', line: 7, reason: missing('actions/checkout') },
      ]);
    });

    it.each([
      [
        'ignore をエイリアスで書く',
        [
          'ig: &ig',
          '  - dependency-name: react',
          'updates:',
          '  - package-ecosystem: npm',
          '    ignore: *ig',
        ],
        5,
      ],
      [
        'マージキーで ignore を持ち込む',
        [
          'base: &b',
          '  ignore:',
          '    - dependency-name: react',
          'updates:',
          '  - package-ecosystem: npm',
          '    <<: *b',
        ],
        6,
      ],
      [
        'update をエイリアスで書く',
        ['base: &b', '  package-ecosystem: npm', 'updates:', '  - *b'],
        4,
      ],
    ])('アンカーとエイリアスは、見直し日を検査できないので報告する（%s）', (_, lines, line) => {
      expect(findProblems('d.yml', lines.join('\n'))).toEqual([
        {
          file: 'd.yml',
          line,
          reason:
            'エイリアス（*name、<<: *name）は使わないでください。ignore の項目のコメントを検査できません',
        },
      ]);
    });

    it('YAML として読めなければ、その場所で報告する', () => {
      expect(findProblems('d.yml', 'updates:\n  - a: 1\n   b: [\n')).toEqual([
        { file: 'd.yml', line: 3, reason: 'YAML として読めません' },
      ]);
    });
  });

  describe('main', () => {
    let root = '';

    afterEach(() => {
      rmSync(root, { recursive: true, force: true });
    });

    function write(files: Record<string, string>) {
      root = mkdtempSync(join(tmpdir(), 'dependabot-'));
      return Object.entries(files).map(([name, content]) => {
        const file = join(root, name);
        writeFileSync(file, content);
        return file;
      });
    }

    it('ファイルが無ければ 0 を返す', () => {
      expect(main([join(tmpdir(), 'no-such-dependabot.yml')])).toBe(0);
    });

    it('問題が無ければ 0 を返し、何も出さない', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      const files = write({
        'dependabot.yml': config('      # 見直し: 2027-02-20\n      - dependency-name: react'),
      });

      expect(main(files)).toBe(0);
      expect(consoleError).not.toHaveBeenCalled();
    });

    it('存在するファイルをすべて検査し、問題ごとに場所と理由を出して 1 を返す', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      const yml = config('      - dependency-name: react');
      const yaml = config('      - dependency-name: vite');
      const files = write({ 'dependabot.yml': yml, 'dependabot.yaml': yaml });

      expect(main([...files, join(root, 'missing.yml')])).toBe(1);
      expect(consoleError.mock.calls).toEqual([
        [`${files[0]}:${lineOf(yml, 'react')}: ${missing('react')}`],
        [`${files[1]}:${lineOf(yaml, 'vite')}: ${missing('vite')}`],
      ]);
    });
  });
});
