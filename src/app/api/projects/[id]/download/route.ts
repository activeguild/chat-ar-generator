import { readArFolder } from '../../../../../lib/server/arZip';
import { errorResponse } from '../../../../../lib/server/http';
import { projectService } from '../../../../../lib/server/instance';
import { createZip } from '../../../../../lib/server/zip';

export const dynamic = 'force-dynamic';

const DOWNLOAD_MESSAGES = {
  missing: 'まだ AR ページを書き出していません',
  busy: 'AR ページを書き出している途中です。少し待ってからもう一度ダウンロードしてください',
} as const;

/** 書き出した AR ページのフォルダを ZIP で返す（自分のサーバーやホスティングに置けるように） */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  const service = projectService();
  const project = await service.get(id);
  if (!project.ok) return errorResponse(project.status, project.error);
  const folder = await readArFolder(service.outputDir(id));
  // 書き出したことがあるのにフォルダが無いのは、入れ替えの途中（消してから作り直したものを置くまで）
  if (folder.kind === 'missing' && project.value.publishedVersion === 0) {
    return errorResponse(404, DOWNLOAD_MESSAGES.missing);
  }
  if (folder.kind !== 'files') return errorResponse(409, DOWNLOAD_MESSAGES.busy);
  return new Response(new Uint8Array(createZip(folder.files, new Date())), {
    headers: {
      'content-type': 'application/zip',
      'content-disposition': `attachment; filename="ar-${id}.zip"`,
      'cache-control': 'no-store',
    },
  });
}
