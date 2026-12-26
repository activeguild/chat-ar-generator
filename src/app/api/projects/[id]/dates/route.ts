import type { DateMarksResponse } from '../../../../../lib/projects/requests';
import { dateMarks } from '../../../../../lib/publish/dateChecks';
import { resultResponse } from '../../../../../lib/server/http';
import { projectService } from '../../../../../lib/server/instance';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  return resultResponse(
    await projectService().get(id),
    ({ config, publishedVersion }): DateMarksResponse => ({
      version: publishedVersion,
      marks: config === null ? [] : dateMarks(config, Date.now()),
    }),
  );
}
