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
      choices: z.array(z.string().max(40)).max(8),
      text: z.string().max(2000),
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
  /** LAN に公開できていない。スマホから開けない URL は出さない */
  | { status: 'unavailable'; reason: string };
/** LAN に公開するサーバーが動いていない（`next dev` を直接起動した・起動中など）ときは share が null */
export type ShareResponse = { share: ShareInfo | null };
