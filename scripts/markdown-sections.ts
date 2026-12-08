import { readdirSync } from 'node:fs';
import { join } from 'node:path';

// 検証フック（.claude/hooks/require-verification.ts）が lint の対象とみなす拡張子とそろえる
const MARKDOWN = /\.(md|markdown)$/i;

export type Section = { name: string; line: number; body: string };

/** 「## 」見出しで区切った節を返す。コードブロックの中の「## 」は見出しと見なさない */
export function sections(text: string): Section[] {
  const result: Section[] = [];
  let current: Section | undefined;
  let inFence = false;
  text.split('\n').forEach((line, index) => {
    if (line.startsWith('```')) inFence = !inFence;
    const name = inFence ? undefined : /^## (\S.*?)\s*$/.exec(line)?.[1];
    if (name !== undefined) {
      current = { name, line: index + 1, body: '' };
      result.push(current);
    } else if (current) {
      current.body += `${line}\n`;
    }
  });
  return result;
}

/** dir 配下の Markdown（.md / .markdown）のうち、README.md と _ で始まるもの（ひな形）を除いたパスを返す */
export function markdownFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter(
      (entry) =>
        entry.isFile() &&
        MARKDOWN.test(entry.name) &&
        entry.name.toLowerCase() !== 'readme.md' &&
        !entry.name.startsWith('_'),
    )
    .map((entry) => join(entry.parentPath, entry.name));
}
