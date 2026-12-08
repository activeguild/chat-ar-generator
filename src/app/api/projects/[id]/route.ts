import type { ProjectResponse } from '../../../../lib/projects/requests';
import { resultResponse } from '../../../../lib/server/http';
import { projectService } from '../../../../lib/server/instance';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  return resultResponse(
    await projectService().get(id),
    (project): ProjectResponse => ({ project }),
  );
}
