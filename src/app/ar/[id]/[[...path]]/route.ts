import { join } from 'node:path';
import { readArFile } from '../../../../lib/server/arFiles';

export const dynamic = 'force-dynamic';

/** 書き出した AR ページ（output/<ID>/）をそのまま返す（チャット画面のプレビュー用） */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const file = await readArFile(join(process.cwd(), 'output'), url.pathname);
  if (file.kind === 'redirect') return Response.redirect(new URL(file.location, url), 308);
  if (file.kind === 'notFound') {
    return new Response('Not Found', {
      status: 404,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }
  // 設定を変えるたびに中身が変わるので、古いページを使わせない
  return new Response(new Uint8Array(file.body), {
    headers: { 'content-type': file.type, 'cache-control': 'no-store' },
  });
}
