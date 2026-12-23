import type { ExampleId } from '../../../lib/ar360/examples';
import {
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
  // 「新しい AR を作る」は本文を送らない
  const body = await request.text();
  const input: { example?: ExampleId } | null =
    body === '' ? {} : parseCreateRequest(parseJson(body));
  if (input === null) return errorResponse(400, '送信の形が正しくありません');
  const project = await projectService().create(input.example);
  return Response.json({ project } satisfies ProjectResponse, { status: 201 });
}
