import type { ErrorResponse } from '../projects/requests';
import type { ServiceResult } from './projectService';

export function errorResponse(status: number, error: string): Response {
  return Response.json({ error } satisfies ErrorResponse, { status });
}

/** サービスの結果を JSON の応答にする。失敗は { error } とステータス */
export function resultResponse<T, B>(result: ServiceResult<T>, body: (value: T) => B): Response {
  return result.ok ? Response.json(body(result.value)) : errorResponse(result.status, result.error);
}
