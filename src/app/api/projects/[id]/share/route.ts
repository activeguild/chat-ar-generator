import type { ShareResponse } from '../../../../../lib/projects/requests';
import { errorResponse } from '../../../../../lib/server/http';
import { projectService } from '../../../../../lib/server/instance';
import { shareInfo } from '../../../../../lib/server/share';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  const project = await projectService().get(id);
  if (!project.ok) return errorResponse(project.status, project.error);
  return Response.json((await shareInfo(request.url, id)) satisfies ShareResponse);
}
