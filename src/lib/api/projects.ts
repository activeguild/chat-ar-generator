import { fitImage } from '../images/fitImage';
import { makePanoramaPreview } from '../images/panoramaPreview';
import { readImageColors } from '../images/readImageColors';
import type {
  CreateRequest,
  DateMarksResponse,
  EditRequestBody,
  ImageResponse,
  MediaResponse,
  MessageRequest,
  ProjectListResponse,
  ProjectResponse,
  RestoreRequestBody,
  ShareCardRequest,
  ShareInfo,
  ShareResponse,
  UploadResponse,
} from '../projects/requests';
import type {
  ImagePurpose,
  ProjectSummary,
  ProjectView,
  UploadedMedia,
  UploadPurpose,
} from '../projects/types';
import { imageSendRule } from '../projects/uploadCheck';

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

/** プロジェクトを作る。from に例・前に作った AR を渡すと、その設定で書き出した状態から始まる。書いた文を渡すと、その文から会話が始まる */
export async function createProject(from?: CreateRequest): Promise<ProjectView> {
  const body = await request<ProjectResponse>(
    '/api/projects',
    from === undefined ? { method: 'POST' } : json(from),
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

/**
 * 前に書き出した内容（version の版）に戻し、Claude にも知らせる（Claude の返答まで待つ）。
 * baseVersion を渡すと、書き出しがその版から進んでいたら戻さずに断られる
 */
export async function restoreVersion(
  id: string,
  version: number,
  baseVersion?: number,
): Promise<ProjectView> {
  const body = await request<ProjectResponse>(
    `/api/projects/${id}/restore`,
    json({ version, baseVersion } satisfies RestoreRequestBody),
    TURN_TIMEOUT_MS,
  );
  return body.project;
}

/** 画像を使い道の上限に縮める（light なら、収まっている重い写真も軽くする）。縮められず、上限のバイト数を超えたままなら投げる。画像でなければそのまま返す */
async function fitted(file: File, purpose: UploadPurpose, light: boolean): Promise<File> {
  const rule = imageSendRule(purpose);
  if (rule === null) return file;
  const image = await fitImage(file, rule.limits, light);
  if (image.size > rule.limits.bytes) throw new Error(rule.message);
  return image;
}

/** 送るファイルのフォーム。360 度背景に使う画像には、先に出す粗い画像を作って付ける（作れなければ付けない） */
async function imageForm(
  original: File,
  purpose: UploadPurpose,
  light: boolean,
): Promise<FormData> {
  const file = await fitted(original, purpose, light);
  const form = new FormData();
  form.append('file', file);
  const preview = purpose === 'background' ? await makePanoramaPreview(file) : null;
  if (preview !== null) form.append('preview', preview);
  return form;
}

/** 色を Claude に伝える画像か。360 度背景のカードの景色と、動画・声では読み取らない（docs/specs/image-colors.md） */
function readsColors(questionId: string | null, purpose: UploadPurpose): boolean {
  return questionId === null || purpose === 'lp' || purpose === 'target';
}

/**
 * ファイルを送る。questionId は画像のカードから送るときの質問の ID（チャット欄の「画像を添付」からなら null）。
 * purpose はカードの用途（チャット欄からなら background）
 */
export async function uploadImage(
  id: string,
  file: File,
  questionId: string | null,
  purpose: UploadPurpose,
): Promise<ProjectView> {
  // チャット欄の「画像を添付」は用途が background で届くが、LP に使う写真のことも多い
  const form = await imageForm(file, purpose, purpose === 'lp' || questionId === null);
  if (questionId !== null) form.append('questionId', questionId);
  if (readsColors(questionId, purpose)) {
    const colors = await readImageColors(form.get('file') as File);
    if (colors !== null) form.append('colors', JSON.stringify(colors));
  }
  const body = await request<UploadResponse>(
    `/api/projects/${id}/assets`,
    { method: 'POST', body: form },
    TURN_TIMEOUT_MS,
  );
  return body.project;
}

/**
 * 編集画面から画像を足す（Claude には送らない）。purpose で上限が変わる（lp = LP の画像、background = 360 度背景）。
 * light が false なら、LP の画像も軽くせず、上限を超えるときだけ縮める
 */
export async function addImage(
  id: string,
  file: File,
  purpose: ImagePurpose,
  light = purpose === 'lp',
): Promise<ImageResponse> {
  const form = await imageForm(file, purpose, light);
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

/** 書き出した文の、過ぎた日時・日付に合わない曜日（docs/specs/publish-date-check.md） */
export const fetchDateMarks = (id: string, signal?: AbortSignal): Promise<DateMarksResponse> =>
  request<DateMarksResponse>(`/api/projects/${id}/dates`, {}, REQUEST_TIMEOUT_MS, signal);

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
