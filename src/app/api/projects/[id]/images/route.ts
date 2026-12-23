import type { ImageResponse } from '../../../../../lib/projects/requests';
import type { ImagePurpose } from '../../../../../lib/projects/types';
import { errorResponse, formFile, resultResponse } from '../../../../../lib/server/http';
import { projectService } from '../../../../../lib/server/instance';

export const dynamic = 'force-dynamic';

const PURPOSES: readonly string[] = ['lp', 'background'] satisfies ImagePurpose[];

/** 編集画面から画像を足す（Claude には送らない） */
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
  const purpose = form?.get('purpose');
  if (!(file instanceof File) || typeof purpose !== 'string' || !PURPOSES.includes(purpose)) {
    return errorResponse(400, '送信の形が正しくありません');
  }
  const data = Buffer.from(await file.arrayBuffer());
  const preview = await formFile(form as FormData, 'preview');
  return resultResponse(
    await projectService().addImage(id, data, purpose as ImagePurpose, preview),
    (value): ImageResponse => value,
  );
}
