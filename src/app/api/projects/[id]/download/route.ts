import type { ArConfig } from '../../../../../lib/ar/config';
import { parseShareCardRequest } from '../../../../../lib/projects/requests';
import { addShareTags, CARD_NAME, cardUrls } from '../../../../../lib/publish/shareTags';
import { arReadme, README_NAME } from '../../../../../lib/server/arReadme';
import { readPublishedFolder } from '../../../../../lib/server/arZip';
import { errorResponse } from '../../../../../lib/server/http';
import { projectService } from '../../../../../lib/server/instance';
import { createZip, type ZipEntry } from '../../../../../lib/server/zip';

export const dynamic = 'force-dynamic';

const DOWNLOAD_MESSAGES = {
  missing: 'まだ AR ページを書き出していません',
  gone: '書き出した AR ページが見つかりません。設定をもう一度書き出してください',
  busy: 'AR ページを書き出している途中です。少し待ってからもう一度ダウンロードしてください',
} as const;

type Params = { params: Promise<{ id: string }> };
type Card = { url: string; image: Buffer };

/** カードを付けるときだけ、index.html に情報を足し、画像を加える。書き出したフォルダは変えない */
function withCard(files: ZipEntry[], config: ArConfig | null, card: Card): ZipEntry[] {
  const text = { title: config?.title ?? 'AR', description: config?.description ?? '' };
  return [
    ...files.map((file) =>
      file.name === 'index.html'
        ? { ...file, data: Buffer.from(addShareTags(file.data.toString('utf8'), card.url, text)) }
        : file,
    ),
    { name: CARD_NAME, data: card.image },
  ];
}

async function zipResponse(id: string, card?: Card): Promise<Response> {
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
  const { config } = project.value;
  const files = card === undefined ? folder.files : withCard(folder.files, config, card);
  const pageUrl = card === undefined ? undefined : cardUrls(card.url).page;
  const readme = { name: README_NAME, data: arReadme(config, pageUrl) };
  const name = card === undefined ? `ar-${id}.zip` : `ar-${id}-card.zip`;
  return new Response(new Uint8Array(createZip([...files, readme], new Date())), {
    headers: {
      'content-type': 'application/zip',
      'content-disposition': `attachment; filename="${name}"`,
      'cache-control': 'no-store',
    },
  });
}

/** 書き出した AR ページのフォルダを、置き方の説明を足して ZIP で返す（自分のサーバーやホスティングに置けるように） */
export async function GET(_request: Request, { params }: Params): Promise<Response> {
  return zipResponse((await params).id);
}

/** GET と同じ ZIP に、LINE や SNS でリンクを送ったときのカードを付けて返す */
export async function POST(request: Request, { params }: Params): Promise<Response> {
  const card = parseShareCardRequest(
    await request.json().catch((cause: unknown) => {
      console.error(cause);
      return null;
    }),
  );
  if (card === null) return errorResponse(400, '送信の形が正しくありません');
  return zipResponse((await params).id, card);
}
