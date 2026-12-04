import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { BetaMessageParam, BetaToolResultBlockParam } from '@anthropic-ai/sdk/resources/beta';
import { z } from 'zod';
import { PANO_FILE, StoredAr360ConfigSchema } from '../ar360/config.ts';
import type { ClaudeBackend, ProjectData, ProjectSummary } from './types';

/** API の経路で、送信の発言が会話のどこから入ったかと、その送信で答えた質問の ID */
export type SendStart = { from: number; answerId: string | null };

/** サーバーだけが持つプロジェクト。Claude に毎回送る会話（history）を含む */
export type ProjectRecord = ProjectData & {
  history: BetaMessageParam[];
  /** 質問への回答と一緒に返す、同じ返答の中の他のツールの結果 */
  pendingToolResults: BetaToolResultBlockParam[];
  pendingToolUseId: string | null;
  /** Claude Code の経路で続ける会話の ID（Claude Code が会話を保存している） */
  sessionId: string | null;
  /** Claude Code の経路で、失敗したときに「再送」で送り直す内容 */
  retryPrompt: string | null;
  /**
   * API の経路で、いまの送信（失敗して再送を待っている送信を含む）の発言が会話のどこから入ったかと、答えた質問の ID。
   * 断られたときに外す範囲に使う
   */
  sendStart: SendStart | null;
  /** 以前の形の設定を読み替えた。次の送信で、読み替えた設定を Claude に伝える */
  configNotice: boolean;
};

const QuestionSchema = z.object({
  id: z.string(),
  text: z.string(),
  options: z.array(z.object({ label: z.string(), value: z.string() })),
  multiple: z.boolean(),
  allowText: z.boolean(),
});

const TimelineItemSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('user'), text: z.string() }),
  z.object({ kind: z.literal('assistant'), text: z.string() }),
  z.object({
    kind: z.literal('question'),
    question: QuestionSchema,
    answer: z.string().nullable(),
  }),
  z.object({ kind: z.literal('notice'), text: z.string() }),
  z.object({ kind: z.literal('error'), text: z.string() }),
]);

// 会話の中身（Claude の返答のブロック）は API の形のまま保存するので、外側の形だけを確かめる
const MessageSchema = z
  .object({
    role: z.enum(['user', 'assistant']),
    content: z.union([z.string(), z.array(z.object({ type: z.string() }).passthrough())]),
  })
  .passthrough();

const PanoSchema = z.object({
  file: z.string().regex(PANO_FILE),
  width: z.number(),
  height: z.number(),
});

const ProjectRecordSchema = z.object({
  id: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  title: z.string().nullable(),
  config: StoredAr360ConfigSchema.nullable(),
  publishedVersion: z.number().int().min(0),
  pendingQuestion: QuestionSchema.nullable(),
  timeline: z.array(TimelineItemSchema),
  needsRetry: z.boolean(),
  uploads: z.array(PanoSchema).optional(),
  // アップロードを別名で保存する前に作ったプロジェクトは、最後の 1 枚だけを pano に持つ
  pano: PanoSchema.nullable().optional(),
  // 経路を記録する前に作ったプロジェクトは API の経路で作ったもの
  backend: z.enum(['api', 'claude-code']).default('api'),
  history: z.array(MessageSchema),
  pendingToolResults: z.array(
    z.object({ type: z.literal('tool_result'), tool_use_id: z.string() }).passthrough(),
  ),
  pendingToolUseId: z.string().nullable(),
  sessionId: z.string().nullable().default(null),
  retryPrompt: z.string().nullable().default(null),
  sendStart: z
    .object({ from: z.number().int().min(0), answerId: z.string().nullable() })
    .nullable()
    .default(null),
  configNotice: z.boolean().default(false),
});

/** project.json が JSON として壊れている、または形が違う */
export class ProjectUnreadableError extends Error {}

const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** パスに使う前に必ず通す（../ などでフォルダの外を指させない） */
export function isProjectId(value: string): boolean {
  return ID_PATTERN.test(value);
}

export function toData(record: ProjectRecord): ProjectData {
  const {
    history: _h,
    pendingToolResults: _r,
    pendingToolUseId: _u,
    sessionId: _s,
    retryPrompt: _p,
    sendStart: _t,
    configNotice: _c,
    ...view
  } = record;
  return view;
}

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === 'ENOENT';
}

export function createProjectStore(root: string) {
  const projectsDir = join(root, 'data', 'projects');
  const projectDir = (id: string) => join(projectsDir, id);
  const projectFile = (id: string) => join(projectDir(id), 'project.json');

  async function write(record: ProjectRecord): Promise<void> {
    await mkdir(projectDir(record.id), { recursive: true });
    // 書きかけのファイルを読まれないよう、別名で書いてから置き換える
    const tmp = `${projectFile(record.id)}.tmp`;
    await writeFile(tmp, JSON.stringify(record, null, 2));
    await rename(tmp, projectFile(record.id));
  }

  async function get(id: string): Promise<ProjectRecord | null> {
    if (!isProjectId(id)) return null;
    let text: string;
    try {
      text = await readFile(projectFile(id), 'utf8');
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
    const unreadable = (cause: unknown) =>
      new ProjectUnreadableError(`project ${id} could not be read`, { cause });
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch (error) {
      throw unreadable(error);
    }
    const parsed = ProjectRecordSchema.safeParse(json);
    if (!parsed.success) throw unreadable(parsed.error);
    const { pano, uploads, ...rest } = parsed.data;
    // radius を持つ設定は、LP・UI・配置を選べるようにする前の形（読み替えたことを Claude に伝える）
    const legacy = typeof (json as { config?: { radius?: unknown } }).config?.radius === 'number';
    return {
      ...rest,
      configNotice: rest.configNotice || legacy,
      uploads: uploads ?? (pano ? [pano] : []),
    } as ProjectRecord;
  }

  return {
    get,

    async create(backend: ClaudeBackend): Promise<ProjectRecord> {
      const now = new Date().toISOString();
      const record: ProjectRecord = {
        id: randomUUID(),
        createdAt: now,
        updatedAt: now,
        title: null,
        config: null,
        publishedVersion: 0,
        pendingQuestion: null,
        pendingToolUseId: null,
        pendingToolResults: [],
        history: [],
        timeline: [],
        needsRetry: false,
        uploads: [],
        backend,
        sessionId: null,
        retryPrompt: null,
        sendStart: null,
        configNotice: false,
      };
      await write(record);
      return record;
    },

    async save(record: ProjectRecord): Promise<ProjectRecord> {
      const saved = { ...record, updatedAt: new Date().toISOString() };
      await write(saved);
      return saved;
    },

    async list(): Promise<ProjectSummary[]> {
      let names: string[];
      try {
        names = await readdir(projectsDir);
      } catch (error) {
        if (isMissing(error)) return [];
        throw error;
      }
      // 壊れた 1 件のために一覧ごと見られなくならないよう、読めないものはログに出して外す
      const records = await Promise.all(
        names.map((id) =>
          get(id).catch((error: unknown) => {
            console.error(error);
            return null;
          }),
        ),
      );
      return records
        .filter((r): r is ProjectRecord => r !== null)
        .map(({ id, title, updatedAt }) => ({ id, title, updatedAt }))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },

    assetPath(id: string, file: string): string {
      return join(projectDir(id), 'assets', file);
    },

    async writeAsset(id: string, file: string, data: Buffer): Promise<string> {
      const path = join(projectDir(id), 'assets', file);
      await mkdir(join(projectDir(id), 'assets'), { recursive: true });
      await writeFile(path, data);
      return path;
    },

    outputDir(id: string): string {
      return join(root, 'output', id);
    },
  };
}

export type ProjectStore = ReturnType<typeof createProjectStore>;
