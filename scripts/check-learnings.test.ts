// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findProblems, LEARNINGS_DIR, main, REQUIRED_SECTIONS } from './check-learnings.ts';

const SECTIONS = ['起きたこと', '原因', '学び', '昇格先'];

const FILE = '2026-11-22-route-cache.md';
const BAD_NAME =
  'ファイル名は「YYYY-MM-DD-<英小文字・数字・ハイフン>.md」にしてください（例: 2026-11-22-route-cache.md）';
const BAD_PROMOTION =
  '「昇格先」は「済: `<パス>`」「検討中: <理由>」「不要: <理由>」のどれか 1 つで書いてください';
const NO_PATH = '「済」には昇格先のファイルを `<パス>` の形で 1 つ以上書いてください';
const missing = (name: string) =>
  `見出し「## ${name}」がありません（docs/learnings/README.md の形で書いてください）`;
const outside = (path: string) =>
  `昇格先「${path}」はリポジトリの外です（リポジトリのルートからの相対パスで書いてください）`;
const notFound = (path: string) =>
  `昇格先「${path}」がありません（移動・削除したなら書き直してください）`;

function learning(overrides: Record<string, string | null> = {}): string {
  const body: Record<string, string | null> = {
    起きたこと: 'batch の途中で失敗した',
    原因: 'Route Handler の GET が既定でキャッシュされると思っていた',
    学び: '複数の書き込みは db.batch にまとめる',
    昇格先: '不要: 判断が要らない',
    ...overrides,
  };
  return [
    '# Route Handler のキャッシュ',
    '',
    ...Object.entries(body).flatMap(([name, text]) =>
      text === null ? [] : [`## ${name}`, '', text, ''],
    ),
  ].join('\n');
}

const lineOf = (text: string, heading: string) => text.split('\n').indexOf(heading) + 1;

describe('check-learnings', () => {
  it('検査対象は docs/learnings、必須の見出しは 4 つ', () => {
    expect(LEARNINGS_DIR).toBe('docs/learnings');
    expect(REQUIRED_SECTIONS).toEqual(SECTIONS);
  });

  describe('findProblems', () => {
    const none = () => false;

    it('名前・見出し・昇格先が正しければ問題なし', () => {
      expect(findProblems(FILE, learning(), none)).toEqual([]);
    });

    it.each([
      '2028-02-29-a.md',
      '2026-12-31-a.md',
      '2026-11-22-a.md',
      '2026-11-22-route-cache-2.md',
      'sub/2026-01-09-x.md',
    ])('ファイル名 %s は正しい', (file) => {
      expect(findProblems(file, learning(), none)).toEqual([]);
    });

    it.each([
      ['route-cache.md', '日付が無い'],
      ['2026-11-22.md', '名前が無い'],
      ['2026-11-22-API.md', '大文字'],
      ['2026-11-22-api_batch.md', 'アンダースコア'],
      ['2026-11-22-api--batch.md', 'ハイフンの連続'],
      ['2026-11-22-api-.md', '末尾のハイフン'],
      ['2026-1-22-api.md', '月が 1 桁'],
      ['26-11-22-api.md', '年が 2 桁'],
      ['2026-11-2-api.md', '日が 1 桁'],
      ['x2026-11-22-api.md', '先頭に余計な文字'],
      ['2026-11-22-api.md.bak', '拡張子の後に余計な文字'],
      ['2026-11-22-api.MD', '拡張子が大文字'],
      ['2026-11-22-api.markdown', '拡張子が .markdown'],
      ['2026-11-22-学び.md', '英数字以外'],
      ['2026-13-01-api.md', '13 月'],
      ['2026-00-01-api.md', '0 月'],
      ['2026-02-29-api.md', 'うるう年でない 2 月 29 日'],
      ['2026-04-31-api.md', '30 日までの月の 31 日'],
      ['2026-11-00-api.md', '0 日'],
      ['2026-01-32-api.md', '32 日'],
    ])('ファイル名 %s は 1 行目で報告する（%s）', (file) => {
      expect(findProblems(file, learning(), none)).toEqual([{ file, line: 1, reason: BAD_NAME }]);
    });

    it.each(SECTIONS)('見出し「%s」が無ければ、1 行目で報告する', (name) => {
      expect(findProblems(FILE, learning({ [name]: null }), none)).toEqual([
        { file: FILE, line: 1, reason: missing(name) },
      ]);
    });

    it.each([
      ['### 学び', '見出しのレベルが違う'],
      ['## 学び（案）', '名前が違う'],
    ])('%s は「## 学び」と見なさない（%s）', (heading) => {
      const text = learning({ 学び: null }).concat(`## 補足\n\n${heading}\n\n- x\n`);
      expect(findProblems(FILE, text, none)).toEqual([
        { file: FILE, line: 1, reason: missing('学び') },
      ]);
    });

    it('コードブロックの中の「## 」は見出しと見なさない', () => {
      const text = learning({ 学び: null }).concat('## 例\n\n```\n## 学び\n```\n');
      expect(findProblems(FILE, text, none)).toEqual([
        { file: FILE, line: 1, reason: missing('学び') },
      ]);
    });

    it.each([
      '不要: 一度きりの事情',
      '検討中: もう 1 件出たら lint にする',
      '  \n不要: 前後の空白は無視する  \n\n',
    ])('昇格先「%s」は正しい', (text) => {
      expect(findProblems(FILE, learning({ 昇格先: text }), none)).toEqual([]);
    });

    it.each([
      ['', '空'],
      ['不要', '理由が無い'],
      ['不要:', 'コロンの後が無い'],
      ['不要: ', 'コロンの後が空白だけ'],
      ['不要:理由', 'コロンの後に空白が無い'],
      ['済み: `a.ts`', '決まった語でない'],
      ['- 不要: 理由', '箇条書き'],
      ['不要: 理由\n検討中: 理由', '2 行以上'],
    ])('昇格先「%s」は見出しの行で報告する（%s）', (text) => {
      const content = learning({ 昇格先: text });
      expect(findProblems(FILE, content, none)).toEqual([
        { file: FILE, line: lineOf(content, '## 昇格先'), reason: BAD_PROMOTION },
      ]);
    });

    it('「済」の昇格先のファイルがあれば問題なし（パスをそのまま問い合わせる）', () => {
      const exists = vi.fn(() => true);
      const content = learning({ 昇格先: '済: `scripts/check-x.ts`、`.claude/rules/worker.md`' });

      expect(findProblems(FILE, content, exists)).toEqual([]);
      expect(exists.mock.calls).toEqual([['scripts/check-x.ts'], ['.claude/rules/worker.md']]);
    });

    it('「済」の昇格先のうち、無いファイルだけを報告する', () => {
      const content = learning({ 昇格先: '済: `a.ts` と `gone.ts`' });
      expect(findProblems(FILE, content, (path) => path === 'a.ts')).toEqual([
        { file: FILE, line: lineOf(content, '## 昇格先'), reason: notFound('gone.ts') },
      ]);
    });

    it.each([
      ['/etc/passwd', '絶対パス'],
      ['..', '親ディレクトリそのもの'],
      ['../ar-studio/package.json', '親ディレクトリ'],
      ['scripts/../../x.ts', '途中で外に出る'],
    ])('「済」のパス %s はリポジトリの外として報告する（%s）', (path) => {
      const exists = vi.fn(() => true);
      const content = learning({ 昇格先: `済: \`${path}\`` });

      expect(findProblems(FILE, content, exists)).toEqual([
        { file: FILE, line: lineOf(content, '## 昇格先'), reason: outside(path) },
      ]);
      expect(exists).not.toHaveBeenCalled();
    });

    it('「済」のパスの途中の .. でも、リポジトリの中に留まるなら認める', () => {
      const content = learning({ 昇格先: '済: `scripts/../lint/a.grit`' });
      expect(findProblems(FILE, content, () => true)).toEqual([]);
    });

    it('「済」にパスが無ければ報告する', () => {
      const content = learning({ 昇格先: '済: lint にした' });
      expect(findProblems(FILE, content, () => true)).toEqual([
        { file: FILE, line: lineOf(content, '## 昇格先'), reason: NO_PATH },
      ]);
    });

    it('「済」の空の `` はパスと見なさない', () => {
      const content = learning({ 昇格先: '済: `` のみ' });
      expect(findProblems(FILE, content, () => true)).toEqual([
        { file: FILE, line: lineOf(content, '## 昇格先'), reason: NO_PATH },
      ]);
    });

    it('「検討中」「不要」の中の `パス` は存在を確かめない', () => {
      const exists = vi.fn(() => false);
      const content = learning({ 昇格先: '検討中: `scripts/check-x.ts` にできそう' });

      expect(findProblems(FILE, content, exists)).toEqual([]);
      expect(exists).not.toHaveBeenCalled();
    });

    it('ファイル名・見出し・昇格先の問題をまとめて報告する', () => {
      const content = learning({ 原因: null, 昇格先: '' });
      expect(findProblems('x.md', content, none)).toEqual([
        { file: 'x.md', line: 1, reason: BAD_NAME },
        { file: 'x.md', line: 1, reason: missing('原因') },
        { file: 'x.md', line: lineOf(content, '## 昇格先'), reason: BAD_PROMOTION },
      ]);
    });
  });

  describe('main', () => {
    let root = '';

    afterEach(() => {
      rmSync(root, { recursive: true, force: true });
    });

    function setup(files: Record<string, string>) {
      root = mkdtempSync(join(tmpdir(), 'learnings-'));
      const dir = join(root, 'learnings');
      mkdirSync(dir);
      for (const [file, content] of Object.entries(files)) {
        writeFileSync(join(dir, file), content);
      }
      return dir;
    }

    it('ディレクトリが無ければ 0 を返す', () => {
      expect(main(join(tmpdir(), 'no-such-learnings-dir'))).toBe(0);
    });

    it('問題が無ければ 0 を返し、何も出さない', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      const dir = setup({ [FILE]: learning() });

      expect(main(dir)).toBe(0);
      expect(consoleError).not.toHaveBeenCalled();
    });

    it('「済」のパスは、実行したディレクトリからの相対パスで確かめる', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      const dir = setup({
        [FILE]: learning({ 昇格先: '済: `package.json`' }),
        '2026-11-23-gone.md': learning({ 昇格先: '済: `no-such-file.ts`' }),
      });

      expect(main(dir)).toBe(1);
      expect(consoleError.mock.calls).toEqual([
        [`${join(dir, '2026-11-23-gone.md')}:15: ${notFound('no-such-file.ts')}`],
      ]);
    });

    it('README.md・_ で始まるファイル・.md 以外・.md で終わるディレクトリは検査しない', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      const dir = setup({
        'README.md': '# 学び',
        '_template.md': learning({ 昇格先: '{済 / 検討中 / 不要}' }),
        'notes.txt': 'メモ',
      });
      mkdirSync(join(dir, 'old.md'));

      expect(main(dir)).toBe(0);
      expect(consoleError).not.toHaveBeenCalled();
    });

    it('サブディレクトリも検査し、ファイル名はディレクトリを除いて見る', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      const dir = setup({});
      mkdirSync(join(dir, '2026'));
      writeFileSync(join(dir, '2026', FILE), learning());
      writeFileSync(join(dir, '2026', 'bad.md'), learning());

      expect(main(dir)).toBe(1);
      expect(consoleError.mock.calls).toEqual([[`${join(dir, '2026', 'bad.md')}:1: ${BAD_NAME}`]]);
    });
  });
});
