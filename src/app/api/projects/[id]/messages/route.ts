import { type ProjectResponse, parseMessageRequest } from '../../../../../lib/projects/requests';
import { errorResponse, resultResponse } from '../../../../../lib/server/http';
import { projectService } from '../../../../../lib/server/instance';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  const input = parseMessageRequest(
    await request.json().catch((cause: unknown) => {
      console.error(cause);
      return null;
    }),
  );
  if (input === null) return errorResponse(400, '送信の形が正しくありません');
  return resultResponse(
    await projectService().send(id, input),
    (project): ProjectResponse => ({ project }),
  );
}
