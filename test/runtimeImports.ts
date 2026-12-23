import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const STATIC_IMPORT = /^(?:import|\}) .*from '\.\/([^']+)';$/gm;

/** ランタイムの entry から順に読まれるファイル（entry 自身と、編集画面だけで読む import() は含めない）と three.core.js */
export function nestedScripts(entry: string): string[] {
  const found = new Set<string>();
  const follow = (file: string) => {
    const code = readFileSync(join(process.cwd(), 'runtime', file), 'utf8');
    for (const [, name] of code.matchAll(STATIC_IMPORT)) {
      if (name === undefined || found.has(name)) continue;
      found.add(name);
      follow(name);
    }
  };
  follow(entry);
  return ['three.core.js', ...Array.from(found).sort()].map((name) => `./${name}`);
}

/** ページの head にある先読みの指定 */
export function preloads(doc: Document): string[] {
  return Array.from(doc.head.querySelectorAll('link[rel="modulepreload"]')).map(
    (link) => link.getAttribute('href') ?? '',
  );
}
