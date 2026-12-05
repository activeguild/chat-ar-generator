import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { isProjectId } from '../projects/store.ts';

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
};

// フォルダの外（../ など）を指せないよう、書き出すファイルの名前の形だけを通す
// 名前の部分には - を使える（アップロードした画像は image-1.png のように番号を付ける）
const FILE_NAME = /^[a-z0-9]+(-[a-z0-9]+)*(\.[a-z0-9]+)+$/;
const AR_PATH = /^\/ar\/([^/]+)(\/[^/]*)?$/;

export type ArFile =
  | { kind: 'file'; type: string; body: Buffer }
  | { kind: 'redirect'; location: string }
  | { kind: 'notFound' };

/**
 * 書き出した AR ページ（<outputRoot>/<ID>/）の中のファイルを、URL のパス（/ar/<ID>/<ファイル>）で引く。
 * チャット画面の開発サーバーと、LAN に公開するサーバーの両方が使う
 */
export async function readArFile(outputRoot: string, pathname: string): Promise<ArFile> {
  const match = AR_PATH.exec(pathname);
  if (match === null) return { kind: 'notFound' };
  const id = match[1] as string;
  if (!isProjectId(id)) return { kind: 'notFound' };
  // ページは ./ar360.js のように相対で読むので、/ar/<ID> は /ar/<ID>/ にそろえる
  if (match[2] === undefined) return { kind: 'redirect', location: `/ar/${id}/` };
  const name = match[2] === '/' ? 'index.html' : match[2].slice(1);
  const type = CONTENT_TYPES[extname(name)];
  if (!FILE_NAME.test(name) || type === undefined) return { kind: 'notFound' };
  try {
    return { kind: 'file', type, body: await readFile(join(outputRoot, id, name)) };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { kind: 'notFound' };
    throw error;
  }
}
