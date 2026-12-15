import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createProjectStore, isProjectId } from '../../../../lib/projects/store';
import { type ArFile, fileResponse, readArFile } from '../../../../lib/server/arFiles';

export const dynamic = 'force-dynamic';

const UPLOADED_IMAGE = /^\/ar\/([^/]+)\/(image-[1-9][0-9]*\.(jpg|png))$/;

/**
 * まだ書き出していないアップロード画像を、プロジェクトのアセットから引く（編集画面のプレビュー用）。
 * このサーバーは PC の中からだけ使える（LAN に出すサーバーは書き出したものだけを返す）
 */
async function readUploadedImage(root: string, pathname: string): Promise<ArFile> {
  const match = UPLOADED_IMAGE.exec(pathname);
  if (match === null || !isProjectId(match[1] as string)) return { kind: 'notFound' };
  const path = createProjectStore(root).assetPath(match[1] as string, match[2] as string);
  try {
    const type = match[3] === 'png' ? 'image/png' : 'image/jpeg';
    return { kind: 'file', type, body: await readFile(path) };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { kind: 'notFound' };
    throw error;
  }
}

/** 書き出した AR ページ（output/<ID>/）をそのまま返す（チャット画面のプレビュー用） */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const root = process.cwd();
  let file = await readArFile(join(root, 'output'), url.pathname);
  if (file.kind === 'notFound') file = await readUploadedImage(root, url.pathname);
  if (file.kind === 'redirect') return Response.redirect(new URL(file.location, url), 308);
  if (file.kind === 'notFound') {
    return new Response('Not Found', {
      status: 404,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }
  const { status, headers, body } = fileResponse(file, request.headers.get('range'));
  return new Response(status === 416 ? null : new Uint8Array(body), { status, headers });
}
