import type { IncomingMessage, ServerResponse } from 'node:http';
import { fileResponse, readArFile } from './arFiles.ts';

/**
 * LAN に公開するサーバーの処理。書き出した AR ページ（/ar/<ID>/...）だけを返し、それ以外は 404。
 * チャット画面と API は認証が無いため LAN に出さない（同じ LAN の誰でも API の利用料を使えてしまう）
 */
export function createArLanHandler(outputRoot: string) {
  return async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const method = request.method ?? 'GET';
    const pathname = new URL(request.url ?? '/', 'http://lan.invalid').pathname;
    try {
      const file =
        method === 'GET' || method === 'HEAD'
          ? await readArFile(outputRoot, pathname)
          : ({ kind: 'notFound' } as const);
      if (file.kind === 'redirect') {
        response.writeHead(308, { location: file.location }).end();
      } else if (file.kind === 'notFound') {
        response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Not Found');
      } else {
        const range = request.headers.range ?? null;
        const { status, headers, body } = fileResponse(file, range);
        response.writeHead(status, headers);
        response.end(method === 'HEAD' ? undefined : body);
      }
    } catch (error) {
      console.error(error);
      response
        .writeHead(500, { 'content-type': 'text/plain; charset=utf-8' })
        .end('Internal Server Error');
    }
  };
}
