import { parseImageColors } from '../../../../../lib/images/imageColors';
import type { UploadResponse } from '../../../../../lib/projects/requests';
import { errorResponse, formFile, resultResponse } from '../../../../../lib/server/http';
import { projectService, SERVICE_MESSAGES } from '../../../../../lib/server/instance';

export const dynamic = 'force-dynamic';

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
  if (!(file instanceof File)) return errorResponse(400, SERVICE_MESSAGES.badImage);
  const question = form?.get('questionId');
  const questionId = typeof question === 'string' ? question : null;
  const data = Buffer.from(await file.arrayBuffer());
  const preview = await formFile(form as FormData, 'preview');
  return resultResponse(
    await projectService().upload(
      id,
      data,
      questionId,
      preview,
      parseImageColors(form?.get('colors')),
    ),
    (value): UploadResponse => value,
  );
}
