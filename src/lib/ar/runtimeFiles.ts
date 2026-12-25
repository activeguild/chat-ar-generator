import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

// 複数行の import は「} from './x.js'」の行で終わる。import() は、編集画面だけで読むものなので拾わない
const IMPORT = /^(?:import '|(?:import|export|\})[^'"\n]* from ')\.\/([\w-]+\.js)'/gm;

/**
 * 生成ページのランタイム（entry と、そこから import でたどれる JavaScript）を from から to へ写す。
 * 名前の一覧をコードに持つと、開発サーバーを動かしたまま新しいコードを取り込んだとき、覚えている古い一覧で
 * 新しいランタイムを写してファイルが欠け、AR が始まらない。写す中身そのものから決める
 */
export async function copyRuntime(from: string, to: string, entry: string): Promise<void> {
  // for...of は、回している間に足したものも回る
  const names = new Set([entry]);
  for (const name of names) {
    const code = await readFile(join(from, name), 'utf8');
    await writeFile(join(to, name), code);
    for (const [, imported] of code.matchAll(IMPORT)) names.add(imported as string);
  }
}
