import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { isProjectId } from '../../../../lib/projects/store';
import { projectService } from '../../../../lib/server/instance';

export const dynamic = 'force-dynamic';

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
};

// フォルダの外（../ など）を指せないよう、書き出すファイルの名前の形だけを通す
const FILE_NAME = /^[a-z0-9]+(\.[a-z0-9]+)+$/;

function notFound(): Response {
  return new Response('Not Found', {
    status: 404,
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
}

/** 書き出した AR ページ（output/<ID>/）をそのまま返す */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; path?: string[] }> },
): Promise<Response> {
  const { id, path = [] } = await params;
  if (!isProjectId(id)) return notFound();
  // ページは ./ar360.js のように相対で読むので、/ar/<ID> は /ar/<ID>/ にそろえる
  if (path.length === 0 && !new URL(request.url).pathname.endsWith('/')) {
    return Response.redirect(new URL(`/ar/${id}/`, request.url), 308);
  }
  const name = path.length === 0 ? 'index.html' : path.length === 1 ? (path[0] as string) : '';
  const type = CONTENT_TYPES[extname(name)];
  if (!FILE_NAME.test(name) || type === undefined) return notFound();
  try {
    const data = await readFile(join(projectService().outputDir(id), name));
    // 設定を変えるたびに中身が変わるので、古いページを使わせない
    return new Response(new Uint8Array(data), {
      headers: { 'content-type': type, 'cache-control': 'no-store' },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return notFound();
    throw error;
  }
}
