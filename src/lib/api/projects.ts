import type { ExampleId } from '../ar360/examples';
import type {
  EditRequestBody,
  ImageResponse,
  MediaResponse,
  MessageRequest,
  ProjectListResponse,
  ProjectResponse,
  ShareCardRequest,
  ShareInfo,
  ShareResponse,
  UploadResponse,
} from '../projects/requests';
import type { ProjectSummary, ProjectView, UploadedMedia } from '../projects/types';

export const REQUEST_TIMEOUT_MS = 15_000;
// サーバーは 1 回の送信を 120 秒で打ち切って結果を返す。その応答を待てるよう少し長くする
export const TURN_TIMEOUT_MS = 150_000;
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

/**
 * 応答が届かなかった失敗（時間切れ・通信断）と、成功（2xx）なのに本文が読めなかった失敗。
 * どちらもサーバーは処理を続けて（または終えて）保存していることがあるので、結果は取り直して確かめる
 */
export function notAnswered(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  return error.status === null || (error.status >= 200 && error.status < 300);
}

export const DOWNLOAD_TIMEOUT_MS = 60_000;

async function send(
  path: string,
  init: RequestInit,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<Response> {
  // 応答が返らない場合に備えて必ず時間で打ち切る（呼び出し側が待ち状態から抜けられるように）
  const timeout = AbortSignal.timeout(timeoutMs);
  try {
    return await fetch(path, {
      ...init,
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    console.error(error);
    throw new ApiError(NETWORK_ERROR, null);
  }
}

async function readJson(response: Response): Promise<unknown> {
  return response.json().catch((cause: unknown) => {
    console.error(cause);
    return null;
  });
}

/** 失敗の応答の本文（{ error }）の文言を持つ ApiError。読めなければ定型の文言 */
function failure(response: Response, body: unknown): ApiError {
  const message = (body as { error?: unknown } | null)?.error;
  return new ApiError(typeof message === 'string' ? message : NETWORK_ERROR, response.status);
}

async function request<T>(
  path: string,
  init: RequestInit,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<T> {
  const response = await send(path, init, timeoutMs, signal);
  const body = await readJson(response);
  if (response.ok && body !== null) return body as T;
  throw failure(response, body);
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

/** プロジェクトを作る。example を渡すと、その例の設定で書き出した状態から始まる */
export async function createProject(example?: ExampleId): Promise<ProjectView> {
  const body = await request<ProjectResponse>(
    '/api/projects',
    example === undefined ? { method: 'POST' } : json({ example }),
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

/** 編集画面の「確定」。手で直した設定を書き出し、Claude にも知らせる（Claude の返答まで待つ） */
export async function confirmEdit(id: string, edit: EditRequestBody): Promise<ProjectView> {
  const body = await request<ProjectResponse>(
    `/api/projects/${id}/edit`,
    json(edit),
    TURN_TIMEOUT_MS,
  );
  return body.project;
}

/** 前に書き出した内容（version の版）に戻し、Claude にも知らせる（Claude の返答まで待つ） */
export async function restoreVersion(id: string, version: number): Promise<ProjectView> {
  const body = await request<ProjectResponse>(
    `/api/projects/${id}/restore`,
    json({ version }),
    TURN_TIMEOUT_MS,
  );
  return body.project;
}

/** 画像を送る。questionId は画像のカードから送るときの質問の ID（チャット欄の「画像を添付」からなら null） */
export async function uploadImage(
  id: string,
  file: File,
  questionId: string | null,
): Promise<ProjectView> {
  const form = new FormData();
  form.append('file', file);
  if (questionId !== null) form.append('questionId', questionId);
  const body = await request<UploadResponse>(
    `/api/projects/${id}/assets`,
    { method: 'POST', body: form },
    TURN_TIMEOUT_MS,
  );
  return body.project;
}

/** 編集画面から画像を足す（Claude には送らない）。purpose で上限が変わる（lp = LP の画像、background = 360 度背景） */
export async function addImage(
  id: string,
  file: File,
  purpose: 'lp' | 'background',
): Promise<ImageResponse> {
  const form = new FormData();
  form.append('file', file);
  form.append('purpose', purpose);
  return request<ImageResponse>(
    `/api/projects/${id}/images`,
    { method: 'POST', body: form },
    REQUEST_TIMEOUT_MS,
  );
}

/** 編集画面から動画・声を足す（Claude には送らない。R17）。動画は大きいので会話と同じだけ待つ */
export async function addMedia(
  id: string,
  file: File,
  kind: UploadedMedia['kind'],
): Promise<MediaResponse> {
  const form = new FormData();
  form.append('file', file);
  form.append('kind', kind);
  return request<MediaResponse>(
    `/api/projects/${id}/media`,
    { method: 'POST', body: form },
    TURN_TIMEOUT_MS,
  );
}

export async function fetchShare(id: string, signal?: AbortSignal): Promise<ShareInfo | null> {
  const body = await request<ShareResponse>(
    `/api/projects/${id}/share`,
    {},
    REQUEST_TIMEOUT_MS,
    signal,
  );
  return body.share;
}

/**
 * 書き出した AR ページの ZIP。card を渡すと、リンクを送ったときのカードを付けた ZIP になる。
 * 中身が大きいことがあるので、打ち切りまでを長めにする
 */
export async function downloadZip(
  id: string,
  signal?: AbortSignal,
  card?: ShareCardRequest,
): Promise<Blob> {
  const init = card === undefined ? {} : json(card);
  const response = await send(`/api/projects/${id}/download`, init, DOWNLOAD_TIMEOUT_MS, signal);
  if (!response.ok) throw failure(response, await readJson(response));
  try {
    return await response.blob();
  } catch (error) {
    if (signal?.aborted) throw error;
    console.error(error);
    throw new ApiError(NETWORK_ERROR, response.status);
  }
}
