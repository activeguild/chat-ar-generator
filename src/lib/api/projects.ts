import type {
  MessageRequest,
  ProjectListResponse,
  ProjectResponse,
  ShareResponse,
  UploadResponse,
} from '../projects/requests';
import type { ProjectSummary, ProjectView } from '../projects/types';

export const REQUEST_TIMEOUT_MS = 15_000;
// Claude の返答（最大 120 秒、1 回まで再試行）と書き出しを待つ
export const TURN_TIMEOUT_MS = 300_000;
export const NETWORK_ERROR = '通信に失敗しました。もう一度お試しください';

/** API が返した文言（あれば）を持つエラー。画面はこの message をそのまま出してよい */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
  }
}

async function request<T>(
  path: string,
  init: RequestInit,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<T> {
  // 応答が返らない場合に備えて必ず時間で打ち切る（呼び出し側が待ち状態から抜けられるように）
  const timeout = AbortSignal.timeout(timeoutMs);
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    console.error(error);
    throw new ApiError(NETWORK_ERROR, null);
  }
  const body: unknown = await response.json().catch(() => null);
  if (response.ok && body !== null) return body as T;
  const message = (body as { error?: unknown } | null)?.error;
  throw new ApiError(typeof message === 'string' ? message : NETWORK_ERROR, response.status);
}

const json = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

export async function fetchProjects(signal?: AbortSignal): Promise<ProjectSummary[]> {
  const body = await request<ProjectListResponse>('/api/projects', {}, REQUEST_TIMEOUT_MS, signal);
  return body.projects;
}

export async function createProject(): Promise<ProjectView> {
  const body = await request<ProjectResponse>(
    '/api/projects',
    { method: 'POST' },
    REQUEST_TIMEOUT_MS,
  );
  return body.project;
}

export async function fetchProject(id: string, signal?: AbortSignal): Promise<ProjectView> {
  const body = await request<ProjectResponse>(
    `/api/projects/${id}`,
    {},
    REQUEST_TIMEOUT_MS,
    signal,
  );
  return body.project;
}

export async function sendMessage(id: string, message: MessageRequest): Promise<ProjectView> {
  const body = await request<ProjectResponse>(
    `/api/projects/${id}/messages`,
    json(message),
    TURN_TIMEOUT_MS,
  );
  return body.project;
}

export function uploadPano(id: string, file: File): Promise<UploadResponse> {
  const form = new FormData();
  form.append('file', file);
  return request<UploadResponse>(
    `/api/projects/${id}/assets`,
    { method: 'POST', body: form },
    TURN_TIMEOUT_MS,
  );
}

export function fetchShare(id: string, signal?: AbortSignal): Promise<ShareResponse> {
  return request<ShareResponse>(`/api/projects/${id}/share`, {}, REQUEST_TIMEOUT_MS, signal);
}
