import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { Ar360Config } from '../ar360/config';
import { publishAr360 } from '../ar360/publish';
import { type AgentDeps, runTurn, type TurnInput, TurnInputError } from '../chat/agent';
import { type ClaudeCodeSdk, runClaudeCodeTurn } from '../chat/claudeCode';
import { imageInfo } from '../images/imageInfo';
import {
  createProjectStore,
  type ProjectRecord,
  ProjectUnreadableError,
  toData,
} from '../projects/store';
import type { ClaudeBackend, PanoImage, ProjectView } from '../projects/types';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
// スマホの WebGL のテクスチャの大きさの上限（端末により 4096〜8192）に収まるようにする
export const MAX_PANO_WIDTH = 8192;
export const MAX_PANO_HEIGHT = 4096;

const BACKEND_LABELS: Record<ClaudeBackend, string> = { api: 'API', 'claude-code': 'Claude Code' };

export const SERVICE_MESSAGES = {
  notFound: 'プロジェクトが見つかりません',
  busy: '前の返答を待っています',
  badImage: 'JPEG か PNG の 10 MB 以下の画像を選んでください',
  notPanorama: '横:縦が 2:1 ではないため、ゆがんで見える場合があります',
  tooLarge: '画像は 8192×4096 画素以下にしてください',
  unreadable: 'このプロジェクトは読み込めません',
} as const;

export type ServiceResult<T> =
  | { ok: true; value: T }
  | { ok: false; status: 400 | 404 | 409 | 422; error: string };

export type ServiceOptions = {
  /** data/ と output/ を置くフォルダ */
  root: string;
  runtimeDir: string;
  threeDir: string;
  /** API の経路で Claude に依頼する */
  createMessage: AgentDeps['createMessage'];
  /** Claude Code の経路で使う Agent SDK */
  claudeCodeSdk: ClaudeCodeSdk;
  /** いま使う経路。プロジェクトはこの経路で作り、別の経路で作ったものは続けられない */
  backend: ClaudeBackend;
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

  function blockedReason(record: ProjectRecord): string | null {
    if (record.backend === options.backend) return null;
    return `このプロジェクトは ${BACKEND_LABELS[record.backend]} で作ったため、いまの設定（${BACKEND_LABELS[options.backend]}）では続けられません`;
  }

  function toView(record: ProjectRecord): ProjectView {
    return {
      ...toData(record),
      waiting: busy.has(record.id),
      blockedReason: blockedReason(record),
    };
  }

  /** プロジェクトを読む。無ければ 404、読み込めなければ 422（ログに残す） */
  async function load(id: string): Promise<ServiceResult<ProjectRecord>> {
    try {
      const record = await store.get(id);
      return record === null ? notFound : { ok: true, value: record };
    } catch (error) {
      if (!(error instanceof ProjectUnreadableError)) throw error;
      console.error(error);
      return { ok: false, status: 422, error: SERVICE_MESSAGES.unreadable };
    }
  }

  /** 会話を進められるプロジェクトを読む（返答待ちのロックの中で呼ぶ） */
  async function loadForTurn(id: string): Promise<ServiceResult<ProjectRecord>> {
    const loaded = await load(id);
    if (!loaded.ok) return loaded;
    const reason = blockedReason(loaded.value);
    return reason === null ? loaded : { ok: false, status: 409, error: reason };
  }

  /** 会話を 1 回進めて保存する。入力が状態に合わなければ TurnInputError */
  async function advance(record: ProjectRecord, input: TurnInput): Promise<ProjectView> {
    const id = record.id;
    // 画像の背景は、Claude が設定で指した画像（アップロード済みかはエージェントが確かめる）を使う
    const publish = (config: Ar360Config) =>
      publishAr360({
        config,
        outputDir: store.outputDir(id),
        runtimeDir: options.runtimeDir,
        threeDir: options.threeDir,
        pano:
          config.background.type === 'image' ? store.assetPath(id, config.background.file) : null,
      });
    const checkpoint = async (r: ProjectRecord) => {
      await store.save(r);
    };
    let next: ProjectRecord;
    if (record.backend === 'api') {
      next = await runTurn(record, input, {
        createMessage: options.createMessage,
        publish,
        checkpoint,
      });
    } else {
      // Claude Code はこのフォルダに結びつけて会話を保存する（続きの resume にも同じフォルダが要る）
      const workDir = join(options.root, 'data', 'claude-code');
      await mkdir(workDir, { recursive: true });
      next = await runClaudeCodeTurn(record, input, {
        sdk: options.claudeCodeSdk,
        publish,
        checkpoint,
        workDir,
      });
    }
    const saved = await store.save(next);
    // 返したあとでロックが外れる。返す内容は「返答を待っていない」状態にする
    return { ...toView(saved), waiting: false };
  }

  return {
    async create(): Promise<ProjectView> {
      return toView(await store.create(options.backend));
    },

    list: () => store.list(),

    async get(id: string): Promise<ServiceResult<ProjectView>> {
      const loaded = await load(id);
      return loaded.ok ? { ok: true, value: toView(loaded.value) } : loaded;
    },

    send(id: string, input: TurnInput): Promise<ServiceResult<ProjectView>> {
      return locked(id, async () => {
        const loaded = await loadForTurn(id);
        if (!loaded.ok) return loaded;
        try {
          return { ok: true, value: await advance(loaded.value, input) };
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
        const loaded = await loadForTurn(id);
        if (!loaded.ok) return loaded;
        const record = loaded.value;
        const info = data.length <= MAX_UPLOAD_BYTES ? imageInfo(data) : null;
        if (info === null || info.width === 0 || info.height === 0) {
          return { ok: false, status: 400, error: SERVICE_MESSAGES.badImage };
        }
        if (info.width > MAX_PANO_WIDTH || info.height > MAX_PANO_HEIGHT) {
          return { ok: false, status: 400, error: SERVICE_MESSAGES.tooLarge };
        }
        // アップロードごとに別の名前で保存する（断った画像で、前に決めた背景を上書きしない）
        const pano: PanoImage = {
          file: `pano-${record.uploads.length + 1}.${info.type === 'png' ? 'png' : 'jpg'}`,
          width: info.width,
          height: info.height,
        };
        await store.writeAsset(id, pano.file, data);
        const uploads = [...record.uploads, pano];
        const project = await advance({ ...record, uploads }, { kind: 'upload', pano });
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
