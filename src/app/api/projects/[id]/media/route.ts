import type { MediaResponse } from '../../../../../lib/projects/requests';
import type { UploadedMedia } from '../../../../../lib/projects/types';
import { errorResponse, resultResponse } from '../../../../../lib/server/http';
import { projectService } from '../../../../../lib/server/instance';

export const dynamic = 'force-dynamic';

const KINDS: readonly string[] = ['video', 'audio'] satisfies UploadedMedia['kind'][];

/** 編集画面から動画・声を足す（Claude には送らない。R17） */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  const form = await request.formData().catch((cause: unknown) => {
    console.error(cause);
    return null;
  });
  const file = form?.get('file');
  const kind = form?.get('kind');
  if (!(file instanceof File) || typeof kind !== 'string' || !KINDS.includes(kind)) {
    return errorResponse(400, '送信の形が正しくありません');
  }
  const data = Buffer.from(await file.arrayBuffer());
  return resultResponse(
    await projectService().addMedia(id, data, kind as UploadedMedia['kind']),
    (value): MediaResponse => value,
  );
}
