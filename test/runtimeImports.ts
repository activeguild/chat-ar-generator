import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const STATIC_IMPORT = /(?:^import |from )'\.\/([^']+)';$/gm;

function importsOf(file: string): string[] {
  const folder = file.startsWith('three.') ? 'node_modules/three/build' : 'runtime';
  const code = readFileSync(join(process.cwd(), folder, file), 'utf8');
  return Array.from(code.matchAll(STATIC_IMPORT), (match) => match[1] as string);
}

/** ページが読む three.module.js とランタイムの entry から、順に読まれるファイル（編集画面だけで読む import() は含めない） */
export function nestedScripts(entry: string): string[] {
  const found = new Set<string>();
  const queue = ['three.module.js', entry];
  for (const file of queue) {
    for (const name of importsOf(file)) {
      if (found.has(name)) continue;
      found.add(name);
      queue.push(name);
    }
  }
  return Array.from(found, (name) => `./${name}`).sort();
}

/** ページの head にある先読みの指定 */
export function preloads(doc: Document): string[] {
  return Array.from(
    doc.head.querySelectorAll('link[rel="modulepreload"]'),
    (link) => link.getAttribute('href') ?? '',
  ).sort();
}
