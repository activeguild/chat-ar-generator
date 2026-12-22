import { arReadme, README_NAME } from '../../../../../lib/server/arReadme';
import { readPublishedFolder } from '../../../../../lib/server/arZip';
import { errorResponse } from '../../../../../lib/server/http';
import { projectService } from '../../../../../lib/server/instance';
import { createZip } from '../../../../../lib/server/zip';

export const dynamic = 'force-dynamic';

const DOWNLOAD_MESSAGES = {
  missing: 'まだ AR ページを書き出していません',
  gone: '書き出した AR ページが見つかりません。設定をもう一度書き出してください',
  busy: 'AR ページを書き出している途中です。少し待ってからもう一度ダウンロードしてください',
} as const;

/** 書き出した AR ページのフォルダを、置き方の説明を足して ZIP で返す（自分のサーバーやホスティングに置けるように） */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  const service = projectService();
  const project = await service.get(id);
  if (!project.ok) return errorResponse(project.status, project.error);
  const folder = await readPublishedFolder(
    service.outputDir(id),
    project.value.publishedVersion > 0,
  );
  if (folder.kind === 'missing') return errorResponse(404, DOWNLOAD_MESSAGES.missing);
  if (folder.kind === 'gone') return errorResponse(404, DOWNLOAD_MESSAGES.gone);
  if (folder.kind === 'busy') return errorResponse(409, DOWNLOAD_MESSAGES.busy);
  const readme = { name: README_NAME, data: arReadme(project.value.config) };
  return new Response(new Uint8Array(createZip([...folder.files, readme], new Date())), {
    headers: {
      'content-type': 'application/zip',
      'content-disposition': `attachment; filename="ar-${id}.zip"`,
      'cache-control': 'no-store',
    },
  });
}
