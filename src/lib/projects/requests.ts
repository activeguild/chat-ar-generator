import { z } from 'zod';
import type { TurnInput } from '../chat/agent';
import type { ProjectSummary, ProjectView } from './types';

const MessageRequestSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('start') }).strict(),
  z.object({ kind: z.literal('retry') }).strict(),
  z.object({ kind: z.literal('text'), text: z.string().max(2000) }).strict(),
  z
    .object({
      kind: z.literal('answer'),
      questionId: z.string().max(200),
      // 質問に無い選択肢・長すぎる記述は、質問と照らして「回答の形」の誤りとして返す（formatAnswer）。
      // ここでは極端に大きい本文だけを断る
      choices: z.array(z.string().max(1000)).max(100),
      text: z.string().max(100_000),
    })
    .strict(),
]);

/** POST /api/projects/<ID>/messages の本文。アップロードは別の API から入る */
export type MessageRequest = z.infer<typeof MessageRequestSchema>;

export function parseMessageRequest(value: unknown): Exclude<TurnInput, { kind: 'upload' }> | null {
  const result = MessageRequestSchema.safeParse(value);
  return result.success ? result.data : null;
}

export type ErrorResponse = { error: string };
export type ProjectListResponse = { projects: ProjectSummary[] };
export type ProjectResponse = { project: ProjectView };
export type UploadResponse = { project: ProjectView; warning: string | null };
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
