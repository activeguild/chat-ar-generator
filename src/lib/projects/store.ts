import { randomUUID } from 'node:crypto';
import { cp, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { BetaMessageParam, BetaToolResultBlockParam } from '@anthropic-ai/sdk/resources/beta';
import { z } from 'zod';
import { ArConfigSchema } from '../ar/config.ts';
import { IMAGE_FILE } from '../ar360/config.ts';
import { upgradeBackground } from '../ar360/scenes.ts';
import { ImageColorsSchema } from '../images/imageColors.ts';
import { AUDIO_FILE, VIDEO_FILE } from '../imageTracking/config.ts';
import { validLabels } from './questionLabels.ts';
import { projectSummary } from './summary.ts';
import type { ClaudeBackend, ProjectData, ProjectSummary } from './types';
import { EMPTY_USAGE } from './usage.ts';
import { recordVersion, type SavedVersion } from './versions.ts';

/** API の経路で、送信の発言が会話のどこから入ったかと、その送信で答えた質問の ID */
export type SendStart = { from: number; answerId: string | null };

/** サーバーだけが持つプロジェクト。Claude に毎回送る会話（history）を含む */
export type ProjectRecord = ProjectData & {
  history: BetaMessageParam[];
  /** 質問への回答と一緒に返す、同じ返答の中の他のツールの結果 */
  pendingToolResults: BetaToolResultBlockParam[];
  pendingToolUseId: string | null;
  /**
   * ユーザーが自分で打った文（チャット欄・自由記述欄）。リンクの URL はここにあるものだけを使わせる（R7。
   * 選択肢のラベルや吹き出しは Claude が書いたものを含むので数えない）。画面には渡さない
   */
  typedTexts: string[];
  /** Claude Code の経路で続ける会話の ID（Claude Code が会話を保存している） */
  sessionId: string | null;
  /** Claude Code の経路で、失敗したときに「再送」で送り直す内容 */
  retryPrompt: string | null;
  /**
   * API の経路で、いまの送信（失敗して再送を待っている送信を含む）の発言が会話のどこから入ったかと、答えた質問の ID。
   * 断られたときに外す範囲に使う
   */
  sendStart: SendStart | null;
  /** いまの送信（失敗して再送を待っている送信を含む）が「残りはお任せで仕上げる」か。その返答では質問させない */
  finishing?: boolean | undefined;
  /** 書き出した内容の記録（古い順。いまの版を含む）。画面には設定を除いて渡す */
  versions: SavedVersion[];
};

const OptionsSchema = z.array(
  z.object({ label: z.string(), value: z.string(), colors: z.array(z.string()).optional() }),
);

const QuestionSchema = z.object({
  id: z.string(),
  text: z.string(),
  options: OptionsSchema,
  multiple: z.boolean(),
  allowText: z.boolean(),
  image: z.boolean(),
  purpose: z.enum(['lp', 'background', 'target', 'video', 'audio']).optional(),
  // Claude から受け付けるときと同じ形（2〜4 個・見出し 1〜20 文字で、改行・コロンを含まず重ならない）。外れたものは答えられないカードになる
  parts: z
    .array(
      z.object({
        label: z.string().min(1).max(20),
        text: z.string(),
        options: OptionsSchema,
        multiple: z.boolean(),
        allowText: z.boolean(),
      }),
    )
    .min(2)
    .max(4)
    .refine(
      (parts) =>
        parts.every((p) => p.label === p.label.trim()) && validLabels(parts.map((p) => p.label)),
    )
    .optional(),
});

const TimelineItemSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('user'), text: z.string() }),
  z.object({
    kind: z.literal('assistant'),
    text: z.string(),
    published: z.literal(true).optional(),
    changes: z.array(z.string()).optional(),
  }),
  z.object({
    kind: z.literal('question'),
    question: QuestionSchema,
    answer: z.string().nullable(),
    published: z.literal(true).optional(),
    changes: z.array(z.string()).optional(),
  }),
  z.object({ kind: z.literal('notice'), text: z.string() }),
  z.object({ kind: z.literal('error'), text: z.string() }),
]);

// 会話の中身（Claude の返答のブロック）は API の形のまま保存するので、外側の形だけを確かめる
const MessageSchema = z
  .object({
    role: z.enum(['user', 'assistant']),
    content: z.array(z.object({ type: z.string() }).passthrough()),
  })
  .passthrough();

const UploadedImageSchema = z.object({
  file: z.string().regex(IMAGE_FILE),
  width: z.number(),
  height: z.number(),
  bytes: z.number(),
  target: z.object({ features: z.number() }).optional(),
  preview: z.literal(true).optional(),
  colors: ImageColorsSchema.optional(),
  sample: z.literal(true).optional(),
});

const UploadedMediaSchema = z.union([
  z.object({
    file: z.string().regex(VIDEO_FILE),
    kind: z.literal('video'),
    bytes: z.number(),
    seconds: z.number(),
  }),
  z.object({
    file: z.string().regex(AUDIO_FILE),
    kind: z.literal('audio'),
    bytes: z.number(),
    seconds: z.number(),
  }),
]);

const Tokens = z.number().int().min(0);
const UsageSchema = z.object({
  inputTokens: Tokens,
  cacheReadTokens: Tokens,
  cacheWriteTokens: Tokens,
  cacheWrite1hTokens: Tokens,
  outputTokens: Tokens,
});

/** 色で描く背景の版を近い景色に置き換える。置き換えたことは、次に書き出したときにユーザーへ伝えるので残す */
function upgradeVersion(version: SavedVersion): SavedVersion {
  const config = upgradeBackground(version.config);
  return config === version.config ? version : { ...version, config, sceneReplaced: true };
}

const ProjectRecordSchema = z.object({
  id: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  title: z.string().nullable(),
  // 色で描く背景をやめる前に作ったプロジェクトは、近い景色に置き換えて読み込む（scene-background.md の R5）
  // 置き換えたかどうかは versions のいまの版に残す
  config: z.preprocess(upgradeBackground, ArConfigSchema.nullable()),
  publishedVersion: z.number().int().min(0),
  pendingQuestion: QuestionSchema.nullable(),
  timeline: z.array(TimelineItemSchema),
  needsRetry: z.boolean(),
  uploads: z.array(UploadedImageSchema),
  // 動画・声を受け付ける前に作ったプロジェクトは持たないので、空として読み込む
  media: z.array(UploadedMediaSchema).default([]),
  // 打った文を記録する前に作ったプロジェクトは持たないので、空として読み込む
  typedTexts: z.array(z.string()).default([]),
  backend: z.enum(['api', 'claude-code']),
  // この機能より前に作ったプロジェクトは使用量を持たないので、0 として読み込む
  usage: UsageSchema.default(EMPTY_USAGE),
  history: z.array(MessageSchema),
  pendingToolResults: z.array(
    z.object({ type: z.literal('tool_result'), tool_use_id: z.string() }).passthrough(),
  ),
  pendingToolUseId: z.string().nullable(),
  sessionId: z.string().nullable(),
  retryPrompt: z.string().nullable(),
  sendStart: z
    .object({ from: z.number().int().min(0), answerId: z.string().nullable() })
    .nullable(),
  finishing: z.boolean().optional(),
  // 設定の形は、戻すときに確かめる（前の版 1 つが古い形なだけで、プロジェクトを開けなくしない）。
  // 記録を始める前に作ったプロジェクトは持たない
  versions: z
    .array(
      z
        .object({
          version: z.number().int().min(1),
          savedAt: z.string(),
          label: z.string(),
          config: z.unknown(),
          sceneReplaced: z.literal(true).optional(),
          startsOnScene: z.literal(true).optional(),
        })
        .transform((v) => upgradeVersion({ ...v, config: v.config })),
    )
    .default([]),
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
    finishing: _f,
    typedTexts: _x,
    versions: _v,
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

  const outputDir = (id: string) => join(root, 'output', id);

  /** 作りかけのフォルダを消す。消せなくても、呼び出し側は作れなかった元の理由を投げる */
  const discard = (dir: string) =>
    rm(dir, { recursive: true, force: true }).catch((error: unknown) => console.error(error));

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
    const record = parsed.data as ProjectRecord;
    // 記録を始める前のプロジェクトでは、最後の発言が書き出しのきっかけとは限らないので、タイトルを出す
    const { config } = json as Pick<ProjectRecord, 'config'>;
    const versions = recordVersion({ ...record, config, timeline: [] }, record.updatedAt, {});
    return { ...record, versions: versions.map(upgradeVersion) };
  }

  return {
    get,

    /** prepare は、保存する前に中身を作る（失敗したら、作りかけのプロジェクトを残さずに投げる） */
    async create(
      backend: ClaudeBackend,
      prepare: (empty: ProjectRecord) => Promise<ProjectRecord> = async (empty) => empty,
    ): Promise<ProjectRecord> {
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
        media: [],
        backend,
        usage: EMPTY_USAGE,
        sessionId: null,
        retryPrompt: null,
        sendStart: null,
        typedTexts: [],
        versions: [],
      };
      try {
        const filled = await prepare(record);
        const prepared = { ...filled, versions: recordVersion(filled, now) };
        await write(prepared);
        return prepared;
      } catch (error) {
        // 書き出しは <ID>.tmp に書いてから入れ替えるので、途中のものも消す
        const output = outputDir(record.id);
        await Promise.all([projectDir(record.id), output, `${output}.tmp`].map(discard));
        throw error;
      }
    },

    async save(record: ProjectRecord): Promise<ProjectRecord> {
      const updatedAt = new Date().toISOString();
      const saved = { ...record, updatedAt, versions: recordVersion(record, updatedAt) };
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
        .map(projectSummary)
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

    /** 素材（アップロードと、そこから作った画像）をすべて写す。素材が無ければ何もしない */
    async copyAssets(from: string, to: string): Promise<void> {
      try {
        await cp(join(projectDir(from), 'assets'), join(projectDir(to), 'assets'), {
          recursive: true,
        });
      } catch (error) {
        if (!isMissing(error)) throw error;
      }
    },

    outputDir,
  };
}

export type ProjectStore = ReturnType<typeof createProjectStore>;
