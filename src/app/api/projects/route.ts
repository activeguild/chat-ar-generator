import type { ProjectListResponse, ProjectResponse } from '../../../lib/projects/requests';
import { projectService } from '../../../lib/server/instance';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  return Response.json({ projects: await projectService().list() } satisfies ProjectListResponse);
}

export async function POST(): Promise<Response> {
  const project = await projectService().create();
  return Response.json({ project } satisfies ProjectResponse, { status: 201 });
}
