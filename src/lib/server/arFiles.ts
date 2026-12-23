import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { isProjectId } from '../projects/store.ts';

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.json': 'application/json; charset=utf-8',
  '.mp4': 'video/mp4',
  '.mp3': 'audio/mpeg',
  // 画像トラッキングのエンジンのライセンス表記。エンジンを配る相手に一緒に届ける
  '.txt': 'text/plain; charset=utf-8',
};

// 用意した景色は名前ごとに中身が決まっている。大きいので、編集画面が体験の視点を組み直すたびに読み直させない
const SCENE_FILE = /^scene-[a-z0-9-]+\.jpg$/;
export const SCENE_CACHE = 'private, max-age=3600';

// フォルダの外（../ など）を指せないよう、書き出すファイルの名前の形だけを通す
// 名前の部分には - を使える（アップロードした画像は image-1.png のように番号を付ける）
const FILE_NAME = /^[a-z0-9]+(-[a-z0-9]+)*(\.[a-z0-9]+)+$/;
const AR_PATH = /^\/ar\/([^/]+)(\/[^/]*)?$/;

/** 生成ページのサーバーが配るファイルの名前か（名前の形と拡張子） */
export function isServedFile(name: string): boolean {
  return FILE_NAME.test(name) && CONTENT_TYPES[extname(name)] !== undefined;
}

export type ArFile =
  /** cache は、中身が変わらないファイルの cache-control */
  | { kind: 'file'; type: string; body: Buffer; cache?: string }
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
  if (!isServedFile(name)) return { kind: 'notFound' };
  const type = CONTENT_TYPES[extname(name)] as string;
  try {
    const body = await readFile(join(outputRoot, id, name));
    return SCENE_FILE.test(name)
      ? { kind: 'file', type, body, cache: SCENE_CACHE }
      : { kind: 'file', type, body };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { kind: 'notFound' };
    throw error;
  }
}

export type ArResponse = { status: 200 | 206 | 416; headers: Record<string, string>; body: Buffer };

const RANGE = /^bytes=(\d*)-(\d*)$/;

/** Range の指定（1 つの範囲だけ）を、含む最初と最後のバイトにする。満たせなければ 'unsatisfiable'、読めなければ null */
function byteRange(header: string, size: number): [number, number] | 'unsatisfiable' | null {
  const match = RANGE.exec(header);
  if (match === null) return null;
  const [, from, to] = match as unknown as [string, string, string];
  if (from === '' && to === '') return null;
  if (from === '') {
    const suffix = Number(to);
    return suffix === 0 ? 'unsatisfiable' : [Math.max(0, size - suffix), size - 1];
  }
  const start = Number(from);
  const end = to === '' ? size - 1 : Math.min(Number(to), size - 1);
  return start >= size || start > end ? 'unsatisfiable' : [start, end];
}

/**
 * 書き出したファイルを、要求の Range に合わせた応答にする（2 つのサーバーで同じにする）。
 * iOS の Safari は動画を部分取得（206）でしか再生しないので、Range に応える
 */
export function fileResponse(
  file: { type: string; body: Buffer; cache?: string },
  range: string | null,
): ArResponse {
  // 設定を変えるたびに中身が変わるので、cache の無いものは古いページを使わせない
  const headers = {
    'content-type': file.type,
    'cache-control': file.cache ?? 'no-store',
    'accept-ranges': 'bytes',
  };
  const size = file.body.length;
  const picked = range === null ? null : byteRange(range, size);
  if (picked === null) return { status: 200, headers, body: file.body };
  if (picked === 'unsatisfiable') {
    return {
      status: 416,
      headers: { ...headers, 'content-range': `bytes */${size}` },
      body: Buffer.alloc(0),
    };
  }
  const [start, end] = picked;
  return {
    status: 206,
    headers: { ...headers, 'content-range': `bytes ${start}-${end}/${size}` },
    body: file.body.subarray(start, end + 1),
  };
}
