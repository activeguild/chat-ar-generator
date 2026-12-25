import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const LINK = /(<link rel="(stylesheet|modulepreload)" href=")\.\/([^"]+)(">\n?)/g;

/**
 * 書き出したフォルダの index.html が読む CSS と JavaScript の URL に、中身から作った版を付ける
 * （docs/specs/ar-page-file-versions.md）。付けないと、上書きした後も、前に開いた端末に残ったものと混ざって読まれる。
 * JavaScript どうしの import は、import map で版の付いた URL に向ける（知らないブラウザは、版の無い URL のまま読む）。
 * unmapped は、import で読まない JavaScript
 */
export async function addFileVersions(folder: string, unmapped: string[]): Promise<void> {
  const files = (await readdir(folder)).filter((file) => /\.(?:js|css)$/.test(file)).sort();
  const urls = new Map<string, string>();
  for (const file of files) {
    const hash = createHash('sha256').update(await readFile(join(folder, file)));
    urls.set(file, `./${file}?v=${hash.digest('hex').slice(0, 10)}`);
  }
  const imports = Object.fromEntries(
    files
      .filter((file) => file.endsWith('.js') && !unmapped.includes(file))
      .map((file) => [`./${file}`, urls.get(file)]),
  );
  const page = join(folder, 'index.html');
  const html = (await readFile(page, 'utf8')).replace(LINK, (_, before, rel, file, after) => {
    const url = urls.get(file);
    // 先読みは速くするためのもの。開発サーバーを動かしたまま新しいコードを取り込むと、先読みの一覧だけが前のまま
    // 残り、もう読まれないファイルを指すことがあるので、書き出しを止めずに外す
    if (url === undefined && rel === 'modulepreload') return '';
    if (url === undefined) throw new Error(`${file} が書き出したフォルダにありません`);
    return `${before}${url}${after}`;
  });
  // 先読みや import が始まった後に置いた import map は、無視するブラウザがある
  const map = `<script type="importmap">${JSON.stringify({ imports })}</script>\n`;
  await writeFile(
    page,
    html.replace('<link rel=', () => `${map}<link rel=`),
  );
}
