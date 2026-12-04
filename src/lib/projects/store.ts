import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { BetaMessageParam, BetaToolResultBlockParam } from '@anthropic-ai/sdk/resources/beta';
import type { ProjectSummary, ProjectView } from './types';

/** サーバーだけが持つプロジェクト。Claude に毎回送る会話（history）を含む */
export type ProjectRecord = ProjectView & {
  history: BetaMessageParam[];
  /** 質問への回答と一緒に返す、同じ返答の中の他のツールの結果 */
  pendingToolResults: BetaToolResultBlockParam[];
  pendingToolUseId: string | null;
};

const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** パスに使う前に必ず通す（../ などでフォルダの外を指させない） */
export function isProjectId(value: string): boolean {
  return ID_PATTERN.test(value);
}

export function toView(record: ProjectRecord): ProjectView {
  const { history: _h, pendingToolResults: _r, pendingToolUseId: _u, ...view } = record;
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
    try {
      return JSON.parse(await readFile(projectFile(id), 'utf8')) as ProjectRecord;
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
  }

  return {
    get,

    async create(): Promise<ProjectRecord> {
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
        pano: null,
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
        names.filter(isProjectId).map((id) =>
          get(id).catch((error: unknown) => {
            console.error(`project ${id} could not be read`, error);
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
