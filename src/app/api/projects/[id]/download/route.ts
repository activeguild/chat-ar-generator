import type { ArConfig } from '../../../../../lib/ar/config';
import { parseShareCardRequest, type ShareCardInput } from '../../../../../lib/projects/requests';
import {
  addShareTags,
  CARD_NAME,
  cardUrls,
  matchesPage,
} from '../../../../../lib/publish/shareTags';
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
  waiting: '返答を待っている間は、カードを付けられません。返答が届いてから、もう一度お試しください',
  stale: 'AR が作り直されました。このページを開き直して、カードを作り直してください',
  mismatch: 'AR ページと保存した設定が食い違っています。設定をもう一度書き出してください',
} as const;

type Params = { params: Promise<{ id: string }> };

function zipResponse(files: ZipEntry[], name: string): Response {
  return new Response(new Uint8Array(createZip(files, new Date())), {
    headers: {
      'content-type': 'application/zip',
      'content-disposition': `attachment; filename="${name}"`,
      'cache-control': 'no-store',
    },
  });
}

/** index.html にカードの情報を足し、画像を加える。書き出したフォルダは変えない。設定と違う内容のページなら null */
function withCard(files: ZipEntry[], config: ArConfig, card: ShareCardInput): ZipEntry[] | null {
  const pages = files.map((file) => {
    if (file.name !== 'index.html') return file;
    const html = file.data.toString('utf8');
    if (!matchesPage(html, config, card.withPicture)) return null;
    return { ...file, data: Buffer.from(addShareTags(html, card.url, config)) };
  });
  if (pages.includes(null)) return null;
  return [...(pages as ZipEntry[]), { name: CARD_NAME, data: card.image }];
}

async function download(id: string, card?: ShareCardInput): Promise<Response> {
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
  if (card === undefined) {
    const readme = { name: README_NAME, data: arReadme(project.value.config) };
    return zipResponse([...folder.files, readme], `ar-${id}.zip`);
  }
  // 返答の途中では、AR ページだけが先に新しくなり、設定は返答の後に保存される。フォルダを読んだ後に
  // 取り直して、画像・設定・AR ページが同じ版だと確かめる
  const latest = await service.get(id);
  if (!latest.ok) return errorResponse(latest.status, latest.error);
  if (latest.value.waiting) return errorResponse(409, DOWNLOAD_MESSAGES.waiting);
  if (latest.value.publishedVersion !== card.version) {
    return errorResponse(409, DOWNLOAD_MESSAGES.stale);
  }
  const { config } = latest.value;
  const files = config === null ? null : withCard(folder.files, config, card);
  if (files === null) return errorResponse(409, DOWNLOAD_MESSAGES.mismatch);
  const readme = { name: README_NAME, data: arReadme(config, cardUrls(card.url).page) };
  return zipResponse([...files, readme], `ar-${id}-card.zip`);
}

/** 書き出した AR ページのフォルダを、置き方の説明を足して ZIP で返す（自分のサーバーやホスティングに置けるように） */
export async function GET(_request: Request, { params }: Params): Promise<Response> {
  return download((await params).id);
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
  return download((await params).id, card);
}
