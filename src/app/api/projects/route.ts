import {
  type CreateRequest,
  type ProjectListResponse,
  type ProjectResponse,
  parseCreateRequest,
} from '../../../lib/projects/requests';
import { errorResponse } from '../../../lib/server/http';
import { projectService } from '../../../lib/server/instance';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  return Response.json({ projects: await projectService().list() } satisfies ProjectListResponse);
}

const parseJson = (body: string): unknown => {
  try {
    return JSON.parse(body);
  } catch (cause) {
    console.error(cause);
    return null;
  }
};

export async function POST(request: Request): Promise<Response> {
  // 「質問に答えながら作る」は本文を送らない
  const body = await request.text();
  const input: CreateRequest | null | undefined =
    body === '' ? undefined : parseCreateRequest(parseJson(body));
  if (input === null) return errorResponse(400, '送信の形が正しくありません');
  if (input !== undefined && 'copyFrom' in input) {
    const copied = await projectService().copy(input.copyFrom);
    if (!copied.ok) return errorResponse(copied.status, copied.error);
    return Response.json({ project: copied.value } satisfies ProjectResponse, { status: 201 });
  }
  const project =
    input !== undefined && 'idea' in input
      ? await projectService().createFromIdea(input.idea)
      : await projectService().create(input?.example);
  return Response.json({ project } satisfies ProjectResponse, { status: 201 });
}
