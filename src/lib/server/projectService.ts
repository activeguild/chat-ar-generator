import { join } from 'node:path';
import { publishAr360 } from '../ar360/publish';
import { type AgentDeps, runTurn, type TurnInput, TurnInputError } from '../chat/agent';
import { imageInfo } from '../images/imageInfo';
import { createProjectStore, type ProjectRecord, toView } from '../projects/store';
import type { PanoImage, ProjectView } from '../projects/types';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export const SERVICE_MESSAGES = {
  notFound: 'プロジェクトが見つかりません',
  busy: '前の返答を待っています',
  badImage: 'JPEG か PNG の 10 MB 以下の画像を選んでください',
  notPanorama: '横:縦が 2:1 ではないため、ゆがんで見える場合があります',
} as const;

export type ServiceResult<T> =
  | { ok: true; value: T }
  | { ok: false; status: 400 | 404 | 409; error: string };

export type ServiceOptions = {
  /** data/ と output/ を置くフォルダ */
  root: string;
  runtimeDir: string;
  threeDir: string;
  createMessage: AgentDeps['createMessage'];
};

export function createProjectService(options: ServiceOptions) {
  const store = createProjectStore(options.root);
  // Claude の返答を待っているプロジェクト。同じプロジェクトへの同時の依頼は 409 にする（会話の順序が壊れるため）
  const busy = new Set<string>();

  async function locked<T>(
    id: string,
    work: () => Promise<ServiceResult<T>>,
  ): Promise<ServiceResult<T>> {
    if (busy.has(id)) return { ok: false, status: 409, error: SERVICE_MESSAGES.busy };
    busy.add(id);
    try {
      return await work();
    } finally {
      busy.delete(id);
    }
  }

  const notFound = { ok: false, status: 404, error: SERVICE_MESSAGES.notFound } as const;

  /** 会話を 1 回進めて保存する。入力が状態に合わなければ TurnInputError */
  async function advance(record: ProjectRecord, input: TurnInput): Promise<ProjectView> {
    const id = record.id;
    const pano = record.pano === null ? null : store.assetPath(id, record.pano.file);
    const next = await runTurn(record, input, {
      createMessage: options.createMessage,
      publish: (config) =>
        publishAr360({
          config,
          outputDir: store.outputDir(id),
          runtimeDir: options.runtimeDir,
          threeDir: options.threeDir,
          pano,
        }),
    });
    return toView(await store.save(next));
  }

  return {
    async create(): Promise<ProjectView> {
      return toView(await store.create());
    },

    list: () => store.list(),

    async get(id: string): Promise<ServiceResult<ProjectView>> {
      const record = await store.get(id);
      return record === null ? notFound : { ok: true, value: toView(record) };
    },

    send(id: string, input: TurnInput): Promise<ServiceResult<ProjectView>> {
      return locked(id, async () => {
        const record = await store.get(id);
        if (record === null) return notFound;
        try {
          return { ok: true, value: await advance(record, input) };
        } catch (error) {
          if (error instanceof TurnInputError) {
            return { ok: false, status: 400, error: error.message };
          }
          throw error;
        }
      });
    },

    /** 360 度画像を保存し、Claude に伝える。2:1 でなければ保存したうえで warning を返す */
    upload(
      id: string,
      data: Buffer,
    ): Promise<ServiceResult<{ project: ProjectView; warning: string | null }>> {
      return locked(id, async () => {
        const record = await store.get(id);
        if (record === null) return notFound;
        const info = data.length <= MAX_UPLOAD_BYTES ? imageInfo(data) : null;
        if (info === null || info.width === 0 || info.height === 0) {
          return { ok: false, status: 400, error: SERVICE_MESSAGES.badImage };
        }
        const pano: PanoImage = {
          file: info.type === 'png' ? 'pano.png' : 'pano.jpg',
          width: info.width,
          height: info.height,
        };
        await store.writeAsset(id, pano.file, data);
        const project = await advance({ ...record, pano }, { kind: 'upload', pano });
        const warning = info.width === info.height * 2 ? null : SERVICE_MESSAGES.notPanorama;
        return { ok: true, value: { project, warning } };
      });
    },

    outputDir: (id: string) => store.outputDir(id),
  };
}

export type ProjectService = ReturnType<typeof createProjectService>;

export const defaultPaths = (cwd: string) => ({
  root: cwd,
  runtimeDir: join(cwd, 'runtime'),
  threeDir: join(cwd, 'node_modules', 'three', 'build'),
});
