import { type ProjectResponse, parseRestoreRequest } from '../../../../../lib/projects/requests';
import { errorResponse, resultResponse } from '../../../../../lib/server/http';
import { projectService } from '../../../../../lib/server/instance';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  const input = parseRestoreRequest(
    await request.json().catch((cause: unknown) => {
      console.error(cause);
      return null;
    }),
  );
  if (input === null) return errorResponse(400, '送信の形が正しくありません');
  return resultResponse(
    await projectService().restore(id, input.version, input.baseVersion),
    (project): ProjectResponse => ({ project }),
  );
}
