// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findProblems, main, REQUIRED_SECTIONS, SPECS_DIR } from './check-specs.ts';

const SECTIONS = [
  '背景・目的',
  '要件',
  '受入基準',
  'やらないこと',
  '決定事項',
  '未決事項',
  '変更履歴',
];

const UNRESOLVED =
  '「未決事項」が「なし」ではありません。不明点はユーザーに確認して「決定事項」に移してから、実装・マージしてください';
const missing = (name: string) =>
  `見出し「## ${name}」がありません（docs/specs/README.md の形で書いてください）`;

function spec(overrides: Record<string, string | null> = {}): string {
  const body: Record<string, string | null> = {
    '背景・目的': '状態を一目で知りたい',
    要件: '- R1: 状態を表示する',
    受入基準: '- 【前提】API が落ちている 【操作】開く 【期待】「異常」と出る',
    やらないこと: '- 履歴の表示',
    決定事項: '| # | 質問 | 回答 |\n| - | - | - |\n| 1 | 色は | 赤 |',
    未決事項: 'なし',
    変更履歴: '- 2026-11-20 作成',
    ...overrides,
  };
  return [
    '# 機能名',
    '',
    ...Object.entries(body).flatMap(([name, text]) =>
      text === null ? [] : [`## ${name}`, '', text, ''],
    ),
  ].join('\n');
}

describe('check-specs', () => {
  it('検査対象は docs/specs、必須の見出しは仕様書の形の 7 つ', () => {
    expect(SPECS_DIR).toBe('docs/specs');
    expect(REQUIRED_SECTIONS).toEqual(SECTIONS);
  });

  describe('findProblems', () => {
    it('見出しがすべてあり、未決事項が「なし」なら問題なし', () => {
      expect(findProblems('a.md', spec())).toEqual([]);
    });

    it('未決事項の前後の空白・空行は無視する', () => {
      expect(findProblems('a.md', spec({ 未決事項: '\n\n  なし  \n\n' }))).toEqual([]);
    });

    it('未決事項が最後の見出しでも、ファイルの終わりまでを本文として読む', () => {
      const text = spec({ 未決事項: null, 変更履歴: '- 作成' }).concat('## 未決事項\n\nなし\n');
      expect(findProblems('a.md', text)).toEqual([]);
    });

    it.each(SECTIONS)(
      '見出し「%s」が無ければ、1 行目で報告する（それ以外は報告しない）',
      (name) => {
        expect(findProblems('a.md', spec({ [name]: null }))).toEqual([
          { file: 'a.md', line: 1, reason: missing(name) },
        ]);
      },
    );

    it('足りない見出しは、必須の順にすべて報告する', () => {
      expect(findProblems('a.md', spec({ 要件: null, 変更履歴: null }))).toEqual([
        { file: 'a.md', line: 1, reason: missing('要件') },
        { file: 'a.md', line: 1, reason: missing('変更履歴') },
      ]);
    });

    it.each([
      ['### 要件', '見出しのレベルが違う'],
      ['## 要件（案）', '名前が違う'],
      ['##要件', '# の後に空白が無い'],
      ['x ## 要件', '行の途中'],
    ])('%s は「## 要件」と見なさない（%s）', (heading) => {
      const text = spec({ 要件: null }).concat(`${heading}\n\n- R1\n`);
      expect(findProblems('a.md', text)).toEqual([
        { file: 'a.md', line: 1, reason: missing('要件') },
      ]);
    });

    it('コードブロックの中の「## 」は見出しと見なさない', () => {
      const text = spec({ 要件: null }).concat('## 例\n\n```markdown\n## 要件\n```\n');
      expect(findProblems('a.md', text)).toEqual([
        { file: 'a.md', line: 1, reason: missing('要件') },
      ]);
    });

    it('コードブロックが閉じた後の「## 」は見出しとして読む', () => {
      const text = spec({ 要件: null }).concat('## 例\n\n```\n## 例の中\n```\n\n## 要件\n\n- R1\n');
      expect(findProblems('a.md', text)).toEqual([]);
    });

    it('未決事項の本文の中のコードブロックも本文に含める', () => {
      const content = spec({ 未決事項: '```\n## なし\n```' });
      const line = content.split('\n').indexOf('## 未決事項') + 1;
      expect(findProblems('a.md', content)).toEqual([{ file: 'a.md', line, reason: UNRESOLVED }]);
    });

    it('見出しの後ろの空白は許す', () => {
      const text = spec({ 要件: null }).concat('## 要件  \n\n- R1\n');
      expect(findProblems('a.md', text)).toEqual([]);
    });

    it.each([
      ['- 色を赤にするか', '質問が残っている'],
      ['', '空'],
      ['なし（確認中）', '「なし」以外の文が付いている'],
      ['なし\n- 色を赤にするか', '「なし」の後に項目がある'],
    ])('未決事項が「%s」なら、見出しの行で報告する（%s）', (text) => {
      const content = spec({ 未決事項: text });
      const line = content.split('\n').indexOf('## 未決事項') + 1;
      expect(findProblems('a.md', content)).toEqual([{ file: 'a.md', line, reason: UNRESOLVED }]);
    });

    it('未決事項の本文は、次の「## 」見出しの手前までで切る（### は本文に含む）', () => {
      const content = spec({ 未決事項: 'なし\n### 補足\n- 残り' });
      const line = content.split('\n').indexOf('## 未決事項') + 1;
      expect(findProblems('a.md', content)).toEqual([{ file: 'a.md', line, reason: UNRESOLVED }]);
    });
  });

  describe('main', () => {
    let root = '';

    afterEach(() => {
      rmSync(root, { recursive: true, force: true });
    });

    function specs(files: Record<string, string>) {
      root = mkdtempSync(join(tmpdir(), 'specs-'));
      const dir = join(root, 'specs');
      mkdirSync(dir);
      for (const [file, content] of Object.entries(files)) {
        writeFileSync(join(dir, file), content);
      }
      return dir;
    }

    it('ディレクトリが無ければ 0 を返す', () => {
      expect(main(join(tmpdir(), 'no-such-specs-dir'))).toBe(0);
    });

    it('問題が無ければ 0 を返し、何も出さない', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      const dir = specs({ 'health.md': spec() });

      expect(main(dir)).toBe(0);
      expect(consoleError).not.toHaveBeenCalled();
    });

    it('README.md・_ で始まるファイル（ひな形）・.md 以外は検査しない', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      const dir = specs({
        'README.md': '# 仕様書',
        '_template.md': spec({ 未決事項: '- {質問}' }),
        'notes.txt': 'メモ',
      });

      expect(main(dir)).toBe(0);
      expect(consoleError).not.toHaveBeenCalled();
    });

    it('サブディレクトリの仕様書も検査する（その中の README.md・_ で始まるファイルは対象外）', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      const dir = specs({});
      mkdirSync(join(dir, 'billing'));
      writeFileSync(join(dir, 'billing', 'invoice.md'), spec({ 要件: null }));
      writeFileSync(join(dir, 'billing', 'README.md'), '# 請求');
      writeFileSync(join(dir, 'billing', '_draft.md'), '# 下書き');

      expect(main(dir)).toBe(1);
      expect(consoleError.mock.calls).toEqual([
        [`${join(dir, 'billing', 'invoice.md')}:1: ${missing('要件')}`],
      ]);
    });

    it('.md で終わるディレクトリは読まない', () => {
      const dir = specs({});
      mkdirSync(join(dir, 'old.md'));

      expect(main(dir)).toBe(0);
    });

    it('問題ごとに場所と理由を出して 1 を返す', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      const unresolved = spec({ 未決事項: '- 色を赤にするか' });
      const dir = specs({
        'a.md': spec({ 要件: null }),
        'b.md': unresolved,
        'c.md': spec(),
      });
      const line = unresolved.split('\n').indexOf('## 未決事項') + 1;

      expect(main(dir)).toBe(1);
      // ファイルの順はファイルシステムに依存するので、順は問わない
      expect(consoleError.mock.calls.map(([message]) => message).sort()).toEqual([
        `${join(dir, 'a.md')}:1: ${missing('要件')}`,
        `${join(dir, 'b.md')}:${line}: ${UNRESOLVED}`,
      ]);
    });
  });
});
