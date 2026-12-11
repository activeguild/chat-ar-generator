import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { type Ar360Config, parseAr360Config } from '../ar360/config';
import {
  cardPurpose,
  IMAGE_MESSAGES,
  type ImageLimits,
  LP_IMAGE_LIMITS,
  UPLOAD_LIMITS,
} from '../ar360/images';
import { publishAr360 } from '../ar360/publish';
import { type AgentDeps, imageError, runTurn, type TurnInput, TurnInputError } from '../chat/agent';
import { type ClaudeCodeSdk, runClaudeCodeTurn } from '../chat/claudeCode';
import type { EditTarget } from '../chat/edit';
import { imageInfo } from '../images/imageInfo';
import {
  createProjectStore,
  type ProjectRecord,
  ProjectUnreadableError,
  toData,
} from '../projects/store';
import type { ClaudeBackend, ImagePurpose, ProjectView, UploadedImage } from '../projects/types';

const BACKEND_LABELS: Record<ClaudeBackend, string> = { api: 'API', 'claude-code': 'Claude Code' };

export const SERVICE_MESSAGES = {
  notFound: 'プロジェクトが見つかりません',
  busy: '前の返答を待っています',
  badImage: IMAGE_MESSAGES.badImage,
  tooLarge: '画像は 8192×4096 画素以下にしてください',
  lpImage: IMAGE_MESSAGES.lpImage,
  staleQuestion: 'この質問にはもう答えられません',
  unreadable: 'このプロジェクトは読み込めません',
  notPublished: 'まだ設定を書き出していません',
  staleEdit: '編集中に設定が変わりました。開き直してください',
} as const;

/** 画像の使い道。lp = LP の画像（5 MB・4096×4096 まで）、background = 360 度背景（10 MB・8192×4096 まで） */
export type { ImagePurpose };

/** 編集画面の「確定」。baseVersion は編集を始めたときの書き出しの版、config は未検証の設定 */
export type EditRequest = { target: EditTarget; baseVersion: number; config: unknown };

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

  /** 設定を output/<ID>/ に書き出す。設定が指す画像（アップロード済みかは呼び出し側が確かめる）を一緒に置く */
  function publisher(id: string) {
    return (config: Ar360Config) =>
      publishAr360({
        config,
        outputDir: store.outputDir(id),
        runtimeDir: options.runtimeDir,
        threeDir: options.threeDir,
        assetPath: (file) => store.assetPath(id, file),
      });
  }

  /**
   * 画像を検証して、アップロードごとに別の名前で保存する（断った画像で、前に決めた画像を上書きしない）。
   * purpose は使い道の上限: lp = LP の画像、background = 360 度背景（チャット欄の「画像を添付」も）
   */
  async function saveImage(
    record: ProjectRecord,
    data: Buffer,
    purpose: ImagePurpose,
  ): Promise<ServiceResult<{ image: UploadedImage; uploads: UploadedImage[] }>> {
    const lp = purpose === 'lp';
    const limits: ImageLimits = lp ? LP_IMAGE_LIMITS : UPLOAD_LIMITS;
    const reject = (error: string) => ({ ok: false, status: 400, error }) as const;
    const info = data.length <= limits.bytes ? imageInfo(data) : null;
    if (info === null || info.width === 0 || info.height === 0) {
      return reject(lp ? SERVICE_MESSAGES.lpImage : SERVICE_MESSAGES.badImage);
    }
    if (info.width > limits.width || info.height > limits.height) {
      return reject(lp ? SERVICE_MESSAGES.lpImage : SERVICE_MESSAGES.tooLarge);
    }
    const image: UploadedImage = {
      file: `image-${record.uploads.length + 1}.${info.type === 'png' ? 'png' : 'jpg'}`,
      width: info.width,
      height: info.height,
      bytes: data.length,
    };
    await store.writeAsset(record.id, image.file, data);
    return { ok: true, value: { image, uploads: [...record.uploads, image] } };
  }

  /** 会話を 1 回進めて保存する。入力が状態に合わなければ TurnInputError */
  async function advance(record: ProjectRecord, input: TurnInput): Promise<ProjectView> {
    const id = record.id;
    const publish = publisher(id);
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

    /**
     * 画像を保存し、Claude に伝える。questionId は画像のカードから送ったときの質問の ID（カードの用途の上限で受け付ける）。
     * チャット欄の「画像を添付」からなら null（360 度背景の上限で受け付け、用途は Claude が聞く）
     */
    upload(
      id: string,
      data: Buffer,
      questionId: string | null = null,
    ): Promise<ServiceResult<{ project: ProjectView }>> {
      return locked(id, async () => {
        const loaded = await loadForTurn(id);
        if (!loaded.ok) return loaded;
        const record = loaded.value;
        let purpose: ImagePurpose = 'background';
        // 古いタブのカードから送られた画像は、保存する前に断る（使われない画像を残さない）
        if (questionId !== null) {
          const question = record.pendingQuestion;
          if (question === null || question.id !== questionId || !question.image) {
            return { ok: false, status: 400, error: SERVICE_MESSAGES.staleQuestion };
          }
          purpose = cardPurpose(question);
        }
        const saved = await saveImage(record, data, purpose);
        if (!saved.ok) return saved;
        const { image, uploads } = saved.value;
        const project = await advance(
          { ...record, uploads },
          { kind: 'upload', image, questionId },
        );
        return { ok: true, value: { project } };
      });
    },

    /** 編集画面から画像を足す。Claude には送らない（使うかどうかは編集の確定で決まる） */
    addImage(
      id: string,
      data: Buffer,
      purpose: ImagePurpose,
    ): Promise<ServiceResult<{ project: ProjectView; image: UploadedImage }>> {
      return locked(id, async () => {
        const loaded = await loadForTurn(id);
        if (!loaded.ok) return loaded;
        const saved = await saveImage(loaded.value, data, purpose);
        if (!saved.ok) return saved;
        const record = await store.save({ ...loaded.value, uploads: saved.value.uploads });
        // 返したあとでロックが外れる。返す内容は「返答を待っていない」状態にする
        const project = { ...toView(record), waiting: false };
        return { ok: true, value: { project, image: saved.value.image } };
      });
    },

    /**
     * 編集画面で手で直した設定を確定する。検証して書き出し・保存してから、Claude に知らせる
     * （Claude の呼び出しが失敗しても、編集は書き出し済みのまま残り、知らせは再送できる）
     */
    edit(id: string, request: EditRequest): Promise<ServiceResult<ProjectView>> {
      return locked(id, async () => {
        const loaded = await loadForTurn(id);
        if (!loaded.ok) return loaded;
        const record = loaded.value;
        const reject = (error: string) => ({ ok: false, status: 400, error }) as const;
        if (record.config === null) return reject(SERVICE_MESSAGES.notPublished);
        // 開いている間に別のタブで Claude が書き出し直していたら、古い設定で上書きしない
        if (request.baseVersion !== record.publishedVersion) {
          return { ok: false, status: 409, error: SERVICE_MESSAGES.staleEdit };
        }
        const parsed = parseAr360Config(request.config);
        if (!parsed.ok) return reject(`設定に誤りがあります:\n${parsed.errors.join('\n')}`);
        const config = parsed.config;
        const missing = imageError(config, record.uploads);
        if (missing !== null) return reject(missing);
        await publisher(id)(config);
        const version = record.publishedVersion + 1;
        const project = await advance(
          { ...record, config, title: config.title, publishedVersion: version },
          { kind: 'edit', target: request.target, before: record.config, config, version },
        );
        return { ok: true, value: project };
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
