// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findArDesignViolations, main } from './check-ar-design.ts';

const found = (css: string) =>
  findArDesignViolations('ar360.css', css).map(({ line, text }) => `${line} ${text}`);

describe('check-ar-design（design-ar.md）', () => {
  it.each([
    ['.note { color: #fff; }', 'color: #fff'],
    ['.note { background: rgba(0, 0, 0, 0.5) }', 'background: rgba(0, 0, 0, 0.5)'],
    ['.note { color: white; }', 'color: white'],
    ['.note { font-size: 13px; }', 'font-size: 13px'],
    ['.note { border-radius: 10px; }', 'border-radius: 10px'],
    ['.note { border-top-left-radius: 3px; }', 'border-top-left-radius: 3px'],
    ['.note { border-radius: var(--radius-item) 4px; }', 'border-radius: var(--radius-item) 4px'],
    ['.lp-how p { font-size: 13px; }', 'font-size: 13px'],
    ['.intro .lp-how h2 { color: #000; }', 'color: #000'],
    // LP の部品と一緒に書いても、AR の部品の分は見る
    ['.lp-list, .note { font-size: 13px; }', 'font-size: 13px'],
    [':root { font-size: 13px; }', 'font-size: 13px'],
    ['body:not(.by-pointer) .note { color: #fff; }', 'color: #fff'],
    ['#photoCount { color: #fff; }', 'color: #fff'],
    ['.note { color: red; }', 'color: red'],
    ['.note { outline: 2px solid Navy; }', 'outline: 2px solid Navy'],
    ['.note { background: oklch(0.7 0.1 200); }', 'background: oklch(0.7 0.1 200)'],
    ['.note { color: rgb(from red r g b); }', 'color: rgb(from red r g b)'],
    ['.note { font: 700 13px sans-serif; }', 'font: 700 13px sans-serif'],
  ])('%s を落とす', (css, text) => {
    expect(found(css)).toEqual([`1 ${text}`]);
  });

  it.each([
    ':root { --veil: rgba(20, 22, 28, 0.74); --card: #ffffff; }',
    '.note { color: var(--ink); background: transparent; }',
    '.note { font-size: var(--text-sm); }',
    '.tool span { font-size: min(var(--text-xs), 3.7vw, 15px); }',
    '.note { font-size: inherit; border-radius: inherit; }',
    '.note { border-radius: var(--radius-surface) var(--radius-surface) 0 0; }',
    '.shutter { border-radius: 50%; }',
    '.lp-btn-pill .btn { border-radius: 999px; }',
    '#photoCount { font-size: 32vmin; }',
    '.lp-list { font-size: 0.95rem; }',
    '#lpImage::after { background: rgba(0, 0, 0, 0.5); }',
    'body:not(.by-pointer) .lp-share button { color: #fff; }',
    '.target-screen { background: #ffffff; }',
    // コメントと絵の中身は見ない
    '.note { /* color: #fff; */ color: var(--ink); }',
    `.icon-x { --icon: url("data:image/svg+xml,%3Csvg stroke='black'/%3E"); }`,
    '.note { white-space: nowrap; }',
    // 色の名前と同じ字を含むだけの値
    '.note { font: inherit; animation: gold-rush 1s; color: color-mix(in srgb, var(--red) 80%, transparent); }',
    '.done-body { mask-image: linear-gradient(#000, transparent); }',
    '@import "https://example.com/a.css";',
    '.note {}',
  ])('%s は落とさない', (css) => {
    expect(found(css)).toEqual([]);
  });

  it('@media の中も見て、書いた行を示す', () => {
    const css = [
      '/* 2 行の',
      '   コメント */',
      '@media (max-width: 480px) {',
      '  .note {',
      '    margin: 0;',
      '    font-size:',
      '      13px;',
      '  }',
      '}',
      '.dock {',
      '  border-radius: 4px;',
      '}',
    ].join('\n');
    expect(found(css)).toEqual(['6 font-size: 13px', '11 border-radius: 4px']);
  });

  describe('main', () => {
    let root = '';
    afterEach(() => rmSync(root, { recursive: true, force: true }));
    const project = (files: Record<string, string>) => {
      root = mkdtempSync(join(tmpdir(), 'ar-design-'));
      for (const [file, content] of Object.entries(files)) writeFileSync(join(root, file), content);
    };

    it('違反が無ければ 0 を返し、CSS 以外は見ない', () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      project({ 'a.css': '.note { margin: 0; }', 'a.js': '.note { color: #fff; }' });
      expect(main(root)).toBe(0);
      expect(error).not.toHaveBeenCalled();
    });

    it('違反ごとに、場所と直し方を出して 1 を返す', () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      project({ 'a.css': '.note {\n  font-size: 13px;\n}' });
      expect(main(root)).toBe(1);
      expect(error.mock.calls).toEqual([
        [
          `${root}/a.css:2: 文字の大きさは --text-* を使ってください（design-ar.md）: font-size: 13px`,
        ],
      ]);
    });
  });
});
