import { z } from 'zod';
import type { ArConfig } from '../ar/config';
import { ALL_EXAMPLE_IDS } from '../ar/examples';
import { EDIT_TARGETS, type EditTarget } from '../chat/edit';
import { imageInfo } from '../images/imageInfo';
import type { DateMark } from '../publish/dateChecks';
import { parsePublicUrl } from '../publish/printQr';
import { CARD_HEIGHT, CARD_WIDTH } from '../publish/shareCard';
import type { EditRequest, SendRequest } from '../server/projectService';
import {
  MAX_IDEA_LENGTH,
  type ProjectSummary,
  type ProjectView,
  type UploadedImage,
  type UploadedMedia,
} from './types';

const CreateRequestSchema = z.union([
  z.object({ example: z.enum(ALL_EXAMPLE_IDS) }).strict(),
  z.object({ copyFrom: z.string().max(100) }).strict(),
  z.object({ idea: z.string().trim().min(1).max(MAX_IDEA_LENGTH) }).strict(),
]);

/**
 * POST /api/projects の本文（例から始めるとき・前に作った AR を元にするとき・作りたいものを書いて始めるとき）。「質問に答えながら作る」は本文を送らない
 */
export type CreateRequest = z.infer<typeof CreateRequestSchema>;

export function parseCreateRequest(value: unknown): CreateRequest | null {
  const result = CreateRequestSchema.safeParse(value);
  return result.success ? result.data : null;
}

const MessageRequestSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('start') }).strict(),
  z.object({ kind: z.literal('retry') }).strict(),
  z
    .object({
      kind: z.literal('text'),
      text: z.string().max(2000),
      // プレビューで押した物を順番で指す文のときの、押したときの書き出しの版（docs/specs/chat-point-object.md の R5）
      baseVersion: z.number().int().min(0).optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('answer'),
      questionId: z.string().max(200),
      // 質問に無い選択肢・長すぎる記述は、質問と照らして「回答の形」の誤りとして返す（formatAnswer）。
      // ここでは極端に大きい本文だけを断る
      choices: z.array(z.string().max(1000)).max(100),
      text: z.string().max(100_000),
      // まとめた質問への質問ごとの回答。質問の数との食い違いも formatAnswer が見る
      parts: z
        .array(
          z
            .object({
              choices: z.array(z.string().max(1000)).max(100),
              text: z.string().max(100_000),
            })
            .strict(),
        )
        .max(10)
        .optional(),
      finish: z.literal(true).optional(),
    })
    .strict(),
]);

/** POST /api/projects/<ID>/messages の本文。アップロードは別の API から入る */
export type MessageRequest = z.infer<typeof MessageRequestSchema>;

export function parseMessageRequest(
  value: unknown,
): Exclude<SendRequest, { kind: 'upload' }> | null {
  const result = MessageRequestSchema.safeParse(value);
  return result.success ? result.data : null;
}

const EditRequestSchema = z
  .object({
    target: z.enum(EDIT_TARGETS),
    baseVersion: z.number().int().min(0),
    // 設定の中身はサービスが設定の検証で確かめ、誤りを項目ごとに返す
    config: z.unknown(),
  })
  .strict();

/** POST /api/projects/<ID>/edit の本文（編集画面の「確定」） */
export type EditRequestBody = { target: EditTarget; baseVersion: number; config: ArConfig };

export function parseEditRequest(value: unknown): EditRequest | null {
  const result = EditRequestSchema.safeParse(value);
  if (!result.success) return null;
  const { target, baseVersion, config } = result.data;
  return { target, baseVersion, config };
}

const RestoreRequestSchema = z
  .object({
    version: z.number().int().min(1),
    baseVersion: z.number().int().min(1).optional(),
  })
  .strict();

/** version は戻す版。baseVersion は「この変更を元に戻す」を出したときの版（一覧から戻すときは無い） */
export type RestoreRequestBody = z.infer<typeof RestoreRequestSchema>;

/** POST /api/projects/<ID>/restore の本文 */
export function parseRestoreRequest(value: unknown): RestoreRequestBody | null {
  const result = RestoreRequestSchema.safeParse(value);
  return result.success ? result.data : null;
}

// 1200 × 630 の PNG は、絵の広さをとどめてあるので（shareCard.ts）、どんな絵でも 1.7 MB ほどまで。base64 は元の 4/3 の長さになる
const MAX_CARD_IMAGE_BYTES = 2 * 1024 * 1024;
const PNG_PREFIX = 'data:image/png;base64,';

const ShareCardRequestSchema = z
  .object({
    url: z.string().max(2000),
    // 画像を作ったときの書き出しの版と、AR の絵を入れたか。画像と AR ページが食い違わないか確かめる
    version: z.number().int().min(1),
    withPicture: z.boolean(),
    image: z
      .string()
      .max(PNG_PREFIX.length + Math.ceil(MAX_CARD_IMAGE_BYTES / 3) * 4)
      .startsWith(PNG_PREFIX),
  })
  .strict();

/** POST /api/projects/<ID>/download の本文（置く先の URL・書き出しの版・AR の絵を入れたか・カードの PNG の data URL） */
export type ShareCardRequest = z.infer<typeof ShareCardRequestSchema>;

export type ShareCardInput = {
  url: string;
  version: number;
  withPicture: boolean;
  image: Buffer;
};

export function parseShareCardRequest(value: unknown): ShareCardInput | null {
  const result = ShareCardRequestSchema.safeParse(value);
  if (!result.success) return null;
  const url = parsePublicUrl(result.data.url, 'card');
  if (!url.ok) return null;
  const image = Buffer.from(result.data.image.slice(PNG_PREFIX.length), 'base64');
  const info = imageInfo(image);
  const fits =
    image.length <= MAX_CARD_IMAGE_BYTES &&
    info?.type === 'png' &&
    info.width === CARD_WIDTH &&
    info.height === CARD_HEIGHT;
  const { version, withPicture } = result.data;
  return fits ? { url: url.url, version, withPicture, image } : null;
}

export type ErrorResponse = { error: string };
export type ProjectListResponse = { projects: ProjectSummary[] };
export type ProjectResponse = { project: ProjectView };
export type UploadResponse = { project: ProjectView };
/** POST /api/projects/<ID>/images の応答（編集画面から足した画像） */
export type ImageResponse = { project: ProjectView; image: UploadedImage };
export type MediaResponse = { project: ProjectView; media: UploadedMedia };
export type ShareInfo =
  | {
      status: 'ready';
      url: string;
      /** QR コードの PNG（data URL） */
      qr: string;
      /** HTTP のときは false（スマホではカメラとセンサーが使えない） */
      secure: boolean;
    }
  /** LAN に公開するサーバーが起動中（`pnpm dev:https` の証明書を作っているなど）。画面は取り直す */
  | { status: 'starting' }
  /** LAN に公開できていない。スマホから開けない URL は出さない */
  | { status: 'unavailable'; reason: string };
/** LAN に公開するサーバーが無い（`next dev` を直接起動した・`pnpm start` など）ときは share が null */
export type ShareResponse = { share: ShareInfo | null };

/** おかしい日付のある文。version は、判定した設定の版 */
export type DateMarksResponse = { version: number; marks: DateMark[] };
