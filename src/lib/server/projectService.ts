import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { type ArConfig, isImageTracking, parseArConfig } from '../ar/config';
import { type AnyExampleId, isImageExample } from '../ar/examples';
import { exampleConfig } from '../ar360/examples';
import {
  cardPurpose,
  IMAGE_MESSAGES,
  type ImageLimits,
  LP_IMAGE_LIMITS,
  PREVIEW_LIMITS,
  UPLOAD_LIMITS,
} from '../ar360/images';
import { publishAr360 } from '../ar360/publish';
import { uploadPreviewFile } from '../ar360/scenes';
import { type AgentDeps, runTurn, type TurnInput, TurnInputError } from '../chat/agent';
import { type ClaudeCodeSdk, runClaudeCodeTurn } from '../chat/claudeCode';
import type { EditTarget } from '../chat/edit';
import { STALE_OBJECT } from '../chat/objectRequests';
import { configError } from '../chat/setConfig';
import { awaitingStart, copyBubble, copyNotice, exampleBubble, ideaBubble } from '../chat/start';
import { STALE_UNDO } from '../chat/undoTarget';
import type { ImageColors } from '../images/imageColors';
import { imageInfo } from '../images/imageInfo';
import { jpegOrientation, orientedSize } from '../images/jpegOrientation';
import { targetUpload } from '../imageTracking/assets';
import { linkUrls } from '../imageTracking/config';
import { exampleTargetFile, imageExample } from '../imageTracking/examples';
import { makeTargetInWorker } from '../imageTracking/makeTargetInWorker';
import { publishImageTracking } from '../imageTracking/publish';
import { fitsTarget, guideFile, luminanceFile } from '../imageTracking/target';
import { mp3Seconds } from '../media/mp3Info';
import { mp4Info } from '../media/mp4Info';
import {
  createProjectStore,
  type ProjectRecord,
  ProjectUnreadableError,
  toData,
} from '../projects/store';
import type {
  ClaudeBackend,
  ImagePurpose,
  ProjectView,
  UploadedImage,
  UploadedMedia,
  UploadPurpose,
} from '../projects/types';
import { MEDIA_LIMITS, MEDIA_MESSAGES, withinSeconds } from '../projects/uploadCheck';
import { recordVersion, versionSummaries } from '../projects/versions';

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
  staleObject: STALE_OBJECT,
  staleUndo: STALE_UNDO,
  missingVersion: 'このバージョンはもう残っていません',
  currentVersion: 'このバージョンは、いまの内容です',
  invalidVersion: 'この内容は、いまの決まりに合わないため戻せません',
  invalidSource: 'この AR は、いまの決まりに合わないため元にできません',
  targetSize: 'かざす画像は短辺 480 画素以上・長辺 640〜4096 画素にしてください',
  ...MEDIA_MESSAGES,
  otherType: '編集画面では AR の種類を変えられません。開き直してください',
} as const;

// H.264 の映像の印（avc3 はパラメータを映像の中に持つ H.264）
const H264 = new Set(['avc1', 'avc3']);

/** 会話の 1 回の送信。baseVersion は、物を順番で指す文を作ったときの書き出しの版（ほかの送信には無い） */
export type SendRequest = TurnInput & { baseVersion?: number };

/** 編集画面の「確定」。baseVersion は編集を始めたときの書き出しの版、config は未検証の設定 */
export type EditRequest = { target: EditTarget; baseVersion: number; config: unknown };

export type ServiceResult<T> =
  { ok: true; value: T } | { ok: false; status: 400 | 404 | 409 | 422; error: string };

export type ServiceOptions = {
  /** data/ と output/ を置くフォルダ */
  root: string;
  runtimeDir: string;
  threeDir: string;
  /** 用意した 360 度画像のあるフォルダ */
  scenesDir: string;
  /** 画像トラッキングのエンジン（xr.js / xr-tracking.js）のあるフォルダ */
  engineDir: string;
  /** 画像トラッキングの例の、見本のかざす画像のあるフォルダ */
  examplesDir: string;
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
  // 値は、前の内容に戻しているならその版、ほかの依頼なら null
  const busy = new Map<string, number | null>();

  async function locked<T>(
    id: string,
    work: () => Promise<ServiceResult<T>>,
    restoring: number | null = null,
  ): Promise<ServiceResult<T>> {
    if (busy.has(id)) return { ok: false, status: 409, error: SERVICE_MESSAGES.busy };
    busy.set(id, restoring);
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
      restoring: busy.get(record.id) ?? null,
      blockedReason: blockedReason(record),
      awaitingStart: awaitingStart(record),
      versions: versionSummaries(record.versions),
    };
  }

  /** 依頼の結果として返すプロジェクト。返したあとでロックが外れるので、返答を待っていない状態にする */
  function settledView(record: ProjectRecord): ProjectView {
    return { ...toView(record), waiting: false, restoring: null };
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

  /**
   * 設定を output/<ID>/ に書き出す。設定が指す素材（アップロード済みかは呼び出し側が確かめる）を一緒に置く。
   * uploads はかざす画像の大きさ（認識用のデータの切り出し）と、360 度背景の粗い画像があるかを引くのに使う
   */
  function publisher(id: string, uploads: UploadedImage[]) {
    const common = {
      outputDir: store.outputDir(id),
      runtimeDir: options.runtimeDir,
      threeDir: options.threeDir,
      assetPath: (file: string) => store.assetPath(id, file),
    };
    return async (config: ArConfig) => {
      if (!isImageTracking(config))
        return publishAr360({ ...common, scenesDir: options.scenesDir, config, uploads });
      const target = targetUpload(config, uploads);
      await publishImageTracking({ ...common, config, target, engineDir: options.engineDir });
    };
  }

  /**
   * 画像を検証して、アップロードごとに別の名前で保存する（断った画像で、前に決めた画像を上書きしない）。
   * purpose は使い道の上限: lp = LP の画像、background = 360 度背景（チャット欄の「画像を添付」も）。
   * preview はブラウザが作った粗い画像。360 度背景のときだけ、受け付けられれば一緒に保存する
   */
  async function saveImage(
    record: ProjectRecord,
    data: Buffer,
    purpose: ImagePurpose | 'target',
    preview: Buffer | null,
  ): Promise<ServiceResult<{ image: UploadedImage; uploads: UploadedImage[] }>> {
    if (purpose === 'target') return saveTarget(record, data);
    const lp = purpose === 'lp';
    const limits: ImageLimits = lp ? LP_IMAGE_LIMITS : UPLOAD_LIMITS;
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
    if (!lp && preview !== null) {
      if (isPreview(preview)) {
        await store.writeAsset(record.id, uploadPreviewFile(image.file), preview);
        image.preview = true;
      } else {
        // 無くても AR は動くので、画像は受け付ける
        console.error('preview rejected:', { id: record.id, bytes: preview.length });
      }
    }
    await store.writeAsset(record.id, image.file, data);
    return { ok: true, value: { image, uploads: [...record.uploads, image] } };
  }

  function isPreview(data: Buffer): boolean {
    const info = data.length <= PREVIEW_LIMITS.bytes ? imageInfo(data) : null;
    if (info?.type !== 'jpeg' || info.width === 0 || info.height === 0) return false;
    return info.width <= PREVIEW_LIMITS.width && info.height <= PREVIEW_LIMITS.height;
  }

  const reject = (error: string) => ({ ok: false, status: 400, error }) as const;

  /**
   * かざす画像を検証し、元の画像と、そこから作った認識用の白黒画像・案内用の縮小画像を保存する。
   * 作れない（読めない）画像は保存しない
   */
  async function saveTarget(
    record: ProjectRecord,
    data: Buffer,
  ): Promise<ServiceResult<{ image: UploadedImage; uploads: UploadedImage[] }>> {
    const info = data.length <= UPLOAD_LIMITS.bytes ? imageInfo(data) : null;
    if (info === null) return reject(SERVICE_MESSAGES.badImage);
    // 大きさは見たときの向き（EXIF を当てた後）で記録する。書き出しの切り出しもこの大きさで決める
    const orientation = info.type === 'jpeg' ? jpegOrientation(data) : 1;
    const { width, height } = orientedSize(info.width, info.height, orientation);
    if (!fitsTarget(width, height)) return reject(SERVICE_MESSAGES.targetSize);
    const made = await makeTargetInWorker(data);
    if (made === null) return reject(SERVICE_MESSAGES.badImage);
    const image: UploadedImage = {
      file: `image-${record.uploads.length + 1}.${info.type === 'png' ? 'png' : 'jpg'}`,
      width,
      height,
      bytes: data.length,
      target: { features: made.features },
    };
    await store.writeAsset(record.id, image.file, data);
    await store.writeAsset(record.id, luminanceFile(image.file), made.luminance);
    await store.writeAsset(record.id, guideFile(image.file), made.guide);
    return { ok: true, value: { image, uploads: [...record.uploads, image] } };
  }

  /** 動画（MP4・H.264・50 MB・60 秒まで）・声（MP3・5 MB・60 秒まで）を検証して保存する */
  async function saveMedia(
    record: ProjectRecord,
    data: Buffer,
    kind: UploadedMedia['kind'],
  ): Promise<ServiceResult<{ media: UploadedMedia; all: UploadedMedia[] }>> {
    let seconds: number;
    if (kind === 'video') {
      if (data.length > MEDIA_LIMITS.video.bytes) return reject(SERVICE_MESSAGES.videoBytes);
      const info = mp4Info(data);
      if (info?.video == null || !H264.has(info.video.codec)) {
        return reject(SERVICE_MESSAGES.videoCodec);
      }
      if (info.fragmented) return reject(SERVICE_MESSAGES.videoFragmented);
      if (info.seconds === null) return reject(SERVICE_MESSAGES.videoLength);
      if (!withinSeconds(info.seconds)) return reject(SERVICE_MESSAGES.videoSeconds);
      seconds = info.seconds;
    } else {
      const length = data.length <= MEDIA_LIMITS.audio.bytes ? mp3Seconds(data) : null;
      if (length === null || !withinSeconds(length)) return reject(SERVICE_MESSAGES.audio);
      seconds = length;
    }
    const count = record.media.filter((m) => m.kind === kind).length + 1;
    const file = kind === 'video' ? `video-${count}.mp4` : `audio-${count}.mp3`;
    const media: UploadedMedia = { file, kind, bytes: data.length, seconds };
    await store.writeAsset(record.id, file, data);
    return { ok: true, value: { media, all: [...record.media, media] } };
  }

  /** Claude を呼ばずに config で書き出した状態のプロジェクトを作る（例から・前に作った AR から） */
  function createPublished(
    config: ArConfig,
    title: string,
    bubble: string,
    seed: Partial<Pick<ProjectRecord, 'uploads' | 'media' | 'typedTexts'>> & {
      assetsFrom?: string;
      /** かざす画像にする見本の、examplesDir の中の名前 */
      sampleTarget?: string;
      /** 吹き出しの次に出す知らせ */
      notice?: string | undefined;
    } = {},
  ): Promise<ProjectRecord> {
    const { assetsFrom, sampleTarget, notice, ...fields } = seed;
    return store.create(options.backend, async (empty) => {
      const begun: ProjectRecord = {
        ...empty,
        ...fields,
        config,
        title,
        publishedVersion: 1,
        timeline: [{ kind: 'user', text: bubble }],
      };
      if (assetsFrom !== undefined) await store.copyAssets(assetsFrom, empty.id);
      if (sampleTarget !== undefined) {
        const saved = await saveTarget(
          empty,
          await readFile(join(options.examplesDir, sampleTarget)),
        );
        if (!saved.ok) throw new Error(`見本のかざす画像 ${sampleTarget} を使えません`);
        begun.uploads = saved.value.uploads.map((image) => ({ ...image, sample: true }));
      }
      await publisher(empty.id, begun.uploads)(config);
      if (notice === undefined) return begun;
      // 前の内容の一覧には、知らせではなく吹き出しの文を出すので、版の記録は知らせを足す前に作る
      return {
        ...begun,
        versions: recordVersion(begun, empty.createdAt),
        timeline: [...begun.timeline, { kind: 'notice', text: notice }],
      };
    });
  }

  /** 会話を 1 回進めて保存する。入力が状態に合わなければ TurnInputError */
  async function advance(record: ProjectRecord, input: TurnInput): Promise<ProjectView> {
    const id = record.id;
    const publish = publisher(id, record.uploads);
    // 途中保存で残した版（手の編集・戻した内容）を、会話を進めた後の保存でも残す。
    // 引き継がないと、この返答の中で Claude が書き出し直したときに消える
    let { versions } = record;
    const checkpoint = async (r: ProjectRecord) => {
      ({ versions } = await store.save(r));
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
    const saved = await store.save({ ...next, versions });
    return settledView(saved);
  }

  return {
    /** 例（example）を渡すと、Claude を呼ばずにその設定で書き出した状態から始める */
    async create(example?: AnyExampleId): Promise<ProjectView> {
      if (example === undefined) return toView(await store.create(options.backend));
      const image = isImageExample(example);
      const config = image ? imageExample(example).config : exampleConfig(example);
      const seed = image ? { sampleTarget: exampleTargetFile(example) } : {};
      return toView(await createPublished(config, config.title, exampleBubble(config.title), seed));
    },

    /** 作りたいもの（idea）を書いた文から始める。書き出しはせず、Claude には開始の依頼で伝える */
    async createFromIdea(idea: string): Promise<ProjectView> {
      const record = await store.create(options.backend, async (empty) => ({
        ...empty,
        timeline: [{ kind: 'user', text: ideaBubble(idea) }],
        typedTexts: [idea],
      }));
      return toView(record);
    },

    /**
     * 前に作った AR（from）と同じ設定・素材で書き出した、新しいプロジェクトを作る。会話は写さず、Claude も呼ばない。
     * from は読むだけなので、返答待ちでも・別の経路で作ったものでも元にできる
     */
    async copy(from: string): Promise<ServiceResult<ProjectView>> {
      const loaded = await load(from);
      if (!loaded.ok) return loaded;
      const { config: saved, title, uploads, media, versions } = loaded.value;
      if (saved === null) return reject(SERVICE_MESSAGES.notPublished);
      const parsed = parseArConfig(saved);
      // 打った文は会話の一部なので写さない。設定に入っている URL だけは、前に確かめたものとして引き継ぐ
      const typedTexts = isImageTracking(saved) ? linkUrls(saved) : [];
      const assets = { uploads, media, typedTexts };
      const error = parsed.ok ? configError(parsed.config, assets) : parsed.errors.join('\n');
      if (!parsed.ok || error !== null) {
        console.error('cannot copy:', { id: from, reason: error });
        return reject(SERVICE_MESSAGES.invalidSource);
      }
      const { config } = parsed;
      // 前の作りのページは、書き出し直すと背景・始まり方が変わる。黙って変えずに知らせる
      const note = versionSummaries(versions)[0]?.note;
      const record = await createPublished(
        config,
        `${config.title}（コピー）`,
        copyBubble(title ?? config.title),
        {
          ...assets,
          assetsFrom: from,
          notice: note === undefined ? undefined : copyNotice(note),
        },
      );
      return { ok: true, value: toView(record) };
    },

    list: () => store.list(),

    async get(id: string): Promise<ServiceResult<ProjectView>> {
      const loaded = await load(id);
      return loaded.ok ? { ok: true, value: toView(loaded.value) } : loaded;
    },

    send(id: string, input: SendRequest): Promise<ServiceResult<ProjectView>> {
      return locked(id, async () => {
        const loaded = await loadForTurn(id);
        if (!loaded.ok) return loaded;
        // 別のタブで物の順番が変わっていたら、文の「3 番目の物」が別の物を指す
        if (
          input.baseVersion !== undefined &&
          input.baseVersion !== loaded.value.publishedVersion
        ) {
          return { ok: false, status: 409, error: SERVICE_MESSAGES.staleObject };
        }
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
     * チャット欄の「画像を添付」からなら null（360 度背景の上限で受け付け、用途は Claude が聞く）。
     * preview はブラウザが作った粗い画像、colors はブラウザが読み取った主な色
     */
    upload(
      id: string,
      data: Buffer,
      questionId: string | null = null,
      preview: Buffer | null = null,
      colors: ImageColors | null = null,
    ): Promise<ServiceResult<{ project: ProjectView }>> {
      return locked(id, async () => {
        const loaded = await loadForTurn(id);
        if (!loaded.ok) return loaded;
        const record = loaded.value;
        let purpose: UploadPurpose = 'background';
        // 古いタブのカードから送られたファイルは、保存する前に断る（使われないファイルを残さない）
        if (questionId !== null) {
          const question = record.pendingQuestion;
          if (question === null || question.id !== questionId || !question.image) {
            return { ok: false, status: 400, error: SERVICE_MESSAGES.staleQuestion };
          }
          purpose = cardPurpose(question);
          if (purpose === 'video' || purpose === 'audio') {
            const media = await saveMedia(record, data, purpose);
            if (!media.ok) return media;
            const project = await advance(
              { ...record, media: media.value.all },
              { kind: 'media', media: media.value.media, questionId },
            );
            return { ok: true, value: { project } };
          }
        }
        // 動画・声は上で返したので、ここに来るのは画像の用途だけ
        const saved = await saveImage(record, data, purpose as ImagePurpose | 'target', preview);
        if (!saved.ok) return saved;
        const image = colors === null ? saved.value.image : { ...saved.value.image, colors };
        const uploads = [...record.uploads, image];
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
      preview: Buffer | null = null,
    ): Promise<ServiceResult<{ project: ProjectView; image: UploadedImage }>> {
      return locked(id, async () => {
        const loaded = await loadForTurn(id);
        if (!loaded.ok) return loaded;
        const saved = await saveImage(loaded.value, data, purpose, preview);
        if (!saved.ok) return saved;
        const record = await store.save({ ...loaded.value, uploads: saved.value.uploads });
        const project = settledView(record);
        return { ok: true, value: { project, image: saved.value.image } };
      });
    },

    /** 編集画面から動画・声を足す（R17）。Claude には送らない（使うかどうかは編集の確定で決まる） */
    addMedia(
      id: string,
      data: Buffer,
      kind: UploadedMedia['kind'],
    ): Promise<ServiceResult<{ project: ProjectView; media: UploadedMedia }>> {
      return locked(id, async () => {
        const loaded = await loadForTurn(id);
        if (!loaded.ok) return loaded;
        const saved = await saveMedia(loaded.value, data, kind);
        if (!saved.ok) return saved;
        const record = await store.save({ ...loaded.value, media: saved.value.all });
        const project = settledView(record);
        return { ok: true, value: { project, media: saved.value.media } };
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
        if (record.config === null) return reject(SERVICE_MESSAGES.notPublished);
        // 開いている間に別のタブで Claude が書き出し直していたら、古い設定で上書きしない
        if (request.baseVersion !== record.publishedVersion) {
          return { ok: false, status: 409, error: SERVICE_MESSAGES.staleEdit };
        }
        const parsed = parseArConfig(request.config);
        if (!parsed.ok) return reject(`設定に誤りがあります:\n${parsed.errors.join('\n')}`);
        const config = parsed.config;
        // 編集画面は開いたときの種類の部品しか持たないので、種類の違う設定は古い画面から送られたもの
        if (isImageTracking(config) !== isImageTracking(record.config)) {
          return { ok: false, status: 409, error: SERVICE_MESSAGES.otherType };
        }
        // 3D の編集画面ではリンクの URL を直接打てる。確定した URL はユーザーが打ったものとして残し、
        // 以後 Claude も使えるようにする（R18）。LP の編集画面には URL の欄が無いので、いままでどおり確かめる
        const typedTexts =
          request.target === 'scene' && isImageTracking(config)
            ? [...new Set([...record.typedTexts, ...linkUrls(config)])]
            : record.typedTexts;
        const missing = configError(config, { ...record, typedTexts });
        if (missing !== null) return reject(missing);
        await publisher(id, record.uploads)(config);
        const version = record.publishedVersion + 1;
        const project = await advance(
          { ...record, typedTexts, config, title: config.title, publishedVersion: version },
          { kind: 'edit', target: request.target, before: record.config, config, version },
        );
        return { ok: true, value: project };
      });
    },

    /**
     * 前に書き出した内容（from の版）に戻す。番号は巻き戻さず、新しい版として書き出し・保存してから Claude に知らせる
     * （編集の確定と同じく、Claude の呼び出しが失敗しても戻した内容は残る）。
     * baseVersion は「この変更を元に戻す」を出したときの版。進んでいたら、間に入った変更まで消えるので戻さない
     */
    restore(id: string, from: number, baseVersion?: number): Promise<ServiceResult<ProjectView>> {
      return locked(
        id,
        async () => {
          const loaded = await loadForTurn(id);
          if (!loaded.ok) return loaded;
          const record = loaded.value;
          if (baseVersion !== undefined && baseVersion !== record.publishedVersion) {
            return { ok: false, status: 409, error: SERVICE_MESSAGES.staleUndo };
          }
          const saved = record.versions.find((v) => v.version === from);
          if (saved === undefined) return reject(SERVICE_MESSAGES.missingVersion);
          if (from === record.publishedVersion) return reject(SERVICE_MESSAGES.currentVersion);
          const parsed = parseArConfig(saved.config);
          const error = parsed.ok ? configError(parsed.config, record) : parsed.errors.join('\n');
          if (!parsed.ok || error !== null) {
            console.error('cannot restore:', { id, version: from, reason: error });
            return reject(SERVICE_MESSAGES.invalidVersion);
          }
          const { config } = parsed;
          await publisher(id, record.uploads)(config);
          const version = record.publishedVersion + 1;
          const project = await advance(
            { ...record, config, title: config.title, publishedVersion: version },
            { kind: 'restore', from, before: record.config, config, version },
          );
          return { ok: true, value: project };
        },
        from,
      );
    },

    outputDir: (id: string) => store.outputDir(id),
  };
}

export type ProjectService = ReturnType<typeof createProjectService>;

export const defaultPaths = (cwd: string) => ({
  root: cwd,
  runtimeDir: join(cwd, 'runtime'),
  threeDir: join(cwd, 'node_modules', 'three', 'build'),
  scenesDir: join(cwd, 'assets', 'scenes'),
  // エンジンは非公開のリポジトリにあり CI から取れないので、必要な 2 ファイルとライセンス表記だけを同梱している（vendor/8thwall/README.md）
  engineDir: join(cwd, 'vendor', '8thwall'),
  examplesDir: join(cwd, 'assets', 'examples'),
});
