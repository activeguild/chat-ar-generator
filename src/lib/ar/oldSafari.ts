import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { transform } from 'esbuild';

/**
 * 生成ページが動く最も古いブラウザ（iOS 16.0 の Safari）。three.js（r187）はクラスの static ブロックを使い、
 * これは Safari 16.4 から。読めないとモジュール全体が読み込まれず、開始ボタンが押せないまま止まる
 */
export const SCRIPT_TARGET = ['ios16', 'safari16'] as const;

const THREE_FILES = ['three.module.js', 'three.core.js'];

/** three.js を、SCRIPT_TARGET が読める書き方に変換し、縮小して to に写す（ライセンスの表示は残す） */
export async function copyThree(from: string, to: string): Promise<void> {
  for (const name of THREE_FILES) {
    const code = await readFile(join(from, name), 'utf8');
    const result = await transform(code, {
      target: [...SCRIPT_TARGET],
      format: 'esm',
      loader: 'js',
      legalComments: 'inline',
      minify: true,
    });
    await writeFile(join(to, name), result.code);
  }
}
