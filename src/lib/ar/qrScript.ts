import { readFile, realpath, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from 'esbuild';
import { SCRIPT_TARGET } from './oldSafari';

/**
 * 生成ページの open-on-phone.js が PC でだけ読む、QR コードのマスを計算する処理（qrcode.js）を to に置く。
 * 依存の qrcode から計算の部分だけを 1 つのファイルにまとめる（画像を作る部分は入れない）
 */
export async function writeQrScript(to: string): Promise<void> {
  const from = await realpath(join(process.cwd(), 'node_modules', 'qrcode'));
  // MIT は、著作権表示とライセンス文を一緒に配ることを求める。dijkstrajs は qrcode が使っていて一緒に入る
  const licenses = [
    `qrcode\n${(await readFile(join(from, 'license'), 'utf8')).trim()}`,
    `dijkstrajs\n${(await readFile(join(from, '..', 'dijkstrajs', 'LICENSE.md'), 'utf8')).trim()}`,
  ];
  const result = await build({
    entryPoints: [join(from, 'lib', 'core', 'qrcode.js')],
    bundle: true,
    format: 'esm',
    target: [...SCRIPT_TARGET],
    minify: true,
    write: false,
    banner: { js: `/*!\n${licenses.join('\n\n')}\n*/` },
  });
  for (const { contents } of result.outputFiles) await writeFile(join(to, 'qrcode.js'), contents);
}
