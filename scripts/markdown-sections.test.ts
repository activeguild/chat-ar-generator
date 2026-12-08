// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { markdownFiles, sections } from './markdown-sections.ts';

describe('sections', () => {
  it('「## 」見出しごとに、名前・行番号・次の見出しまでの本文を返す', () => {
    expect(sections('# 題\n前文\n## A\na1\n### 小\na2\n## B  \nb\n')).toEqual([
      { name: 'A', line: 3, body: 'a1\n### 小\na2\n' },
      { name: 'B', line: 7, body: 'b\n\n' },
    ]);
  });

  it('コードブロックの中の「## 」は見出しにせず、本文に含める', () => {
    expect(sections('## A\n```\n## B\n```\n## C\n')).toEqual([
      { name: 'A', line: 1, body: '```\n## B\n```\n' },
      { name: 'C', line: 5, body: '\n' },
    ]);
  });

  it.each(['##A', '## ', ' ## A', '#### A'])('「%s」は見出しにしない', (line) => {
    expect(sections(`## X\n${line}\n`)).toEqual([{ name: 'X', line: 1, body: `${line}\n\n` }]);
  });
});

describe('markdownFiles', () => {
  let root = '';

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('拡張子は大文字・小文字を問わず .md と .markdown を返す（.mdx などは返さない）', () => {
    root = mkdtempSync(join(tmpdir(), 'md-'));
    for (const file of ['a.MD', 'b.markdown', 'c.Markdown', 'd.mdx', 'e.md.bak', 'README.MD']) {
      writeFileSync(join(root, file), '');
    }

    expect(markdownFiles(root).sort()).toEqual(
      ['a.MD', 'b.markdown', 'c.Markdown'].map((file) => join(root, file)),
    );
  });

  it('README.md・_ で始まるもの・.md 以外・ディレクトリを除き、サブディレクトリまで返す', () => {
    root = mkdtempSync(join(tmpdir(), 'md-'));
    mkdirSync(join(root, 'sub'));
    mkdirSync(join(root, 'dir.md'));
    for (const file of ['a.md', 'README.md', '_t.md', 'b.txt', 'sub/c.md', 'sub/README.md']) {
      writeFileSync(join(root, file), '');
    }

    expect(markdownFiles(root).sort()).toEqual([join(root, 'a.md'), join(root, 'sub', 'c.md')]);
  });
});
