import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { SCENE_IDS, sceneFile, scenePreviewFile } from '../../../../lib/ar360/scenes';
import { createProjectStore, isProjectId } from '../../../../lib/projects/store';
import { type ArFile, fileResponse, readArFile, SCENE_CACHE } from '../../../../lib/server/arFiles';

export const dynamic = 'force-dynamic';

const UPLOADED_ASSET =
  /^\/ar\/([^/]+)\/((?:image-[1-9][0-9]*(?:-preview)?\.(jpg|png))|(?:video-[1-9][0-9]*\.(mp4))|(?:audio-[1-9][0-9]*\.(mp3)))$/;

const SCENE_IMAGE = /^\/ar\/([^/]+)\/(scene-[^/]+)$/;

const TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  mp4: 'video/mp4',
  mp3: 'audio/mpeg',
};

/**
 * まだ書き出していないアップロード画像・動画・声を、プロジェクトのアセットから引く（編集画面のプレビュー用）。
 * このサーバーは PC の中からだけ使える（LAN に出すサーバーは書き出したものだけを返す）
 */
async function readUploadedAsset(root: string, pathname: string): Promise<ArFile> {
  const match = UPLOADED_ASSET.exec(pathname);
  if (match === null || !isProjectId(match[1] as string)) return { kind: 'notFound' };
  const path = createProjectStore(root).assetPath(match[1] as string, match[2] as string);
  try {
    const extension = (match[3] ?? match[4] ?? match[5]) as string;
    return { kind: 'file', type: TYPES[extension] as string, body: await readFile(path) };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { kind: 'notFound' };
    throw error;
  }
}

/** まだ書き出していない景色を、用意した画像から引く（編集画面で選んだ景色を、確定する前のプレビューで見せるため） */
async function readScene(root: string, pathname: string): Promise<ArFile> {
  const match = SCENE_IMAGE.exec(pathname);
  if (match === null || !isProjectId(match[1] as string)) return { kind: 'notFound' };
  const name = match[2] as string;
  const scene = SCENE_IDS.find((id) => [sceneFile(id), scenePreviewFile(id)].includes(name));
  if (scene === undefined) return { kind: 'notFound' };
  const image = name === sceneFile(scene) ? `${scene}.jpg` : `${scene}-preview.jpg`;
  const body = await readFile(join(root, 'assets', 'scenes', image));
  return { kind: 'file', type: TYPES.jpg as string, body, cache: SCENE_CACHE };
}

/** 書き出した AR ページ（output/<ID>/）をそのまま返す（チャット画面のプレビュー用） */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const root = process.cwd();
  let file = await readArFile(join(root, 'output'), url.pathname);
  if (file.kind === 'notFound') file = await readUploadedAsset(root, url.pathname);
  if (file.kind === 'notFound') file = await readScene(root, url.pathname);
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
