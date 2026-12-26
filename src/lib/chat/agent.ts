import { AuthenticationError, CredentialsError } from '@anthropic-ai/sdk';
import type {
  BetaContentBlockParam,
  BetaMessage,
  MessageCreateParamsNonStreaming as BetaMessageCreateParamsNonStreaming,
  BetaToolResultBlockParam,
  BetaToolUseBlock,
} from '@anthropic-ai/sdk/resources/beta';
import type { ArConfig } from '../ar/config';
import { cardPurpose, LP_IMAGE_LIMITS, withinLimits } from '../ar360/images';
import { LOW_DETAIL_FEATURES } from '../imageTracking/target';
import type { ProjectRecord, SendStart } from '../projects/store';
import type { Question, UploadedImage, UploadedMedia, UploadPurpose } from '../projects/types';
import { addUsage, usageFromApi } from '../projects/usage';
import { type Answer, typedAnswerTexts } from './a2ui';
import { assistantText, withHiddenReply } from './assistantText';
import {
  type EditTarget,
  editBubble,
  editMessage,
  isEditMessage,
  restoreBubble,
  restoreMessage,
} from './edit';
import { closingText, refuseQuestion, resolveAnswer } from './finish';
import { tellLayoutMove } from './layoutMove';
import { SYSTEM_PROMPT } from './prompt';
import { markPublished, publishedChanges } from './published';
import { readFirst } from './readFirst';
import { refuseSeason, tellSeason } from './seasonNotice';
import { setConfig } from './setConfig';
import { isStartMessage, makesFromIdea, missedStart, REFUSAL_MESSAGE, startTexts } from './start';
import {
  ASK_USER,
  BAD_QUESTION,
  parseQuestion,
  SET_AR_CONFIG,
  SET_IMAGE_TRACKING_CONFIG,
  TOOLS,
} from './tools';

export const MODEL = 'claude-opus-5-5';
export const MAX_CONFIG_ERRORS = 4;
export const MAX_CALLS_PER_TURN = 10;
/** 1 回の送信の処理全体（Claude への依頼の再試行・ツールの呼び出しを含む）の上限 */
export const TURN_TIMEOUT_MS = 120_000;

export const MESSAGES = {
  credentials:
    'Claude API の認証情報が設定されていません。`ant auth login` を実行するか `.env.local` に `ANTHROPIC_API_KEY` を設定してください',
  failed: 'Claude からの返答を受け取れませんでした。もう一度送ってください',
  config: 'AR の設定を作れませんでした。もう一度送ってください',
  refusal: REFUSAL_MESSAGE,
} as const;

export type TurnInput =
  | { kind: 'start' }
  | { kind: 'text'; text: string }
  | ({ kind: 'answer' } & Answer)
  /** questionId は画像のカードから送ったときの質問の ID。チャット欄の「画像を添付」からなら null */
  | { kind: 'upload'; image: UploadedImage; questionId: string | null }
  /** 動画・声のカードから送った（動画・声はカードからだけ受け付ける） */
  | { kind: 'media'; media: UploadedMedia; questionId: string }
  /** 編集画面で手で編集して確定した。設定は書き出し済みで、version はその版。before は編集前の設定 */
  | {
      kind: 'edit';
      target: EditTarget;
      before: ArConfig | null;
      config: ArConfig;
      version: number;
    }
  /** 前の内容（from の版）に戻した。設定は書き出し済みで、version は新しい版。before は戻す前の設定 */
  | {
      kind: 'restore';
      from: number;
      before: ArConfig | null;
      config: ArConfig;
      version: number;
    }
  | { kind: 'retry' };

export type AgentDeps = {
  /** signal が中断されたら依頼を打ち切る */
  createMessage: (
    params: BetaMessageCreateParamsNonStreaming,
    signal: AbortSignal,
  ) => Promise<BetaMessage>;
  /** テストで短くするためのもの。既定は TURN_TIMEOUT_MS */
  turnTimeoutMs?: number;
  publish: (config: ArConfig) => Promise<void>;
  /** Claude に送る前に、発言を入れたプロジェクトを保存する（サーバーが止まっても発言が残り、再送できる） */
  checkpoint?: (record: ProjectRecord) => Promise<void>;
};

/** 入力がいまの会話の状態と合わない（画面からは送れない形）。route が 400 にする */
export class TurnInputError extends Error {}

export const UNANSWERED = '（ユーザーはこの質問には答えず、次のメッセージを送りました）';
/**
 * 書いた文から作りきる返答が、書き出しに失敗したまま文で終わったときに、その文の後に置く文。
 * 続きが画像の添付なら用途を聞くので、質問してよいかは書かない
 */
export const UNMADE_NOTE = '（AR はまだ書き出せていません）';
/** 断られた発言の代わりに会話に置く文（ツールの呼び出しの前にあった発言は、消すと会話の形が崩れる） */
export const WITHDRAWN = '（ユーザーはこの発言を取り消しました）';

const MB = 1024 * 1024;

function formatBytes(bytes: number): string {
  return bytes < MB ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / MB).toFixed(1)} MB`;
}

function shapeNote({ width, height }: UploadedImage): string {
  return width === height * 2
    ? '横:縦が 2:1 なので 360 度背景に使えます。'
    : '横:縦が 2:1 ではないので、360 度背景にするとゆがみます。';
}

/** 画像から読み取った色を伝える文（docs/specs/image-colors.md）。読み取れていなければ空 */
function colorsNote({ colors }: UploadedImage): string {
  if (colors === undefined) return '';
  const list = colors.main.map(({ color, share }) => `${color}（${share}%）`).join('・');
  return `画像の主な色は、広い順に ${list} です（画素から読み取った値。文字の縁や影の色も混ざります）。`;
}

/** 透けていない地のある画像は、LP の背景と色が違うと四角く浮いて見える */
function edgeNote({ colors }: UploadedImage): string {
  return colors?.edge === undefined
    ? ''
    : `まわりは ${colors.edge} で塗られていて透けていません。LP に置くとき、LP の背景がこれと違う色だと、四角い地が見えます。`;
}

/** チャット欄からアップロードしたことを Claude に伝える文（API と Claude Code の両方の経路で使う）。用途は Claude が聞く */
export function uploadMessage(image: UploadedImage): string {
  const { file, width, height } = image;
  const shape = shapeNote(image);
  const lp = withinLimits(image, LP_IMAGE_LIMITS)
    ? `${colorsNote(image)}${edgeNote(image)}`
    : 'この画像は LP の上限（5 MB 以下・4096×4096 画素以下）を超えるので、LP にも説明の写真にも使えません。';
  return `ユーザーがチャット欄から画像をアップロードしました（ファイル名 ${file}、${width}×${height}、${formatBytes(image.bytes)}）。${shape}用途（360 度背景にするか・LP に使うか・押すと出る説明の写真にするか・使わないか）を ask_user で確認してから使ってください。360 度背景なら background を { "type": "image", "file": "${file}" }、LP なら lp の image・logo の部品や背景の file に "${file}"、説明の写真なら置いた物・部品の info の photo に "${file}" を指定します。${lp}`;
}

/** タイムラインに出す、チャット欄からアップロードしたことの知らせ */
export function uploadNotice(image: UploadedImage): string {
  return `画像（${image.width}×${image.height}）をアップロードしました`;
}

/**
 * 画像のカードからアップロードしたときの、Claude への回答。360 度背景のカードでは 2:1 かどうかも伝え、
 * 2:1 でなければ同意を得るまで使わせない（「ゆがむ」と伝えた直後に「使って」と指示すると、指示のほうに従われる）
 */
export function uploadAnswer(
  image: UploadedImage,
  purpose: UploadPurpose,
  finishing = false,
): string {
  const { file, width, height } = image;
  const head = `画像がアップロードされました（ファイル名 ${file}、${width}×${height}）。`;
  const use = `この質問の用途に、file に "${file}" を指定して使ってください。`;
  if (purpose === 'target') return `${head}${colorsNote(image)}${targetNote(image, finishing)}`;
  const photo = '押すと出る説明の写真なら、file ではなく info の photo に指定します。';
  if (purpose !== 'background')
    return `${head}${use}${photo}${colorsNote(image)}${edgeNote(image)}`;
  if (width === height * 2) return `${head}${shapeNote(image)}${use}`;
  return `${head}${shapeNote(image)}ゆがむことをユーザーに伝えて使うかを ask_user で確かめ、同意を得てから background の file に "${file}" を指定してください（同意の前は set_ar_config で使わない）。`;
}

/** かざす画像のカードの回答の後半。模様が少ない画像は、使えなくはしないが、確かめてもらう（R5） */
function targetNote(image: UploadedImage, finishing: boolean): string {
  const use = `かざす画像として認識用のデータを作りました。set_image_tracking_config の target の file に "${image.file}" を指定してください。`;
  const features = image.target?.features ?? 0;
  if (features >= LOW_DETAIL_FEATURES) return use;
  if (finishing) {
    return `${use}ただし、模様が少なく、認識しにくいかもしれません。聞かずにこのまま使い、仕上がりと一緒に、認識しにくいかもしれないので公開の前にスマホで確かめてほしいことと、別の画像に替えられることを伝えてください。`;
  }
  return `${use}ただし、模様が少なく、認識しにくいかもしれません。このことをユーザーに伝え、別の画像にするか、このまま使ってスマホで確かめるかを ask_user で選んでもらってください（このまま使ってもよい）。`;
}

const MEDIA_LABELS = { video: '動画', audio: '声' } as const;

/** 動画・声のカードからアップロードしたときの、Claude への回答 */
export function mediaAnswer(media: UploadedMedia): string {
  const label = MEDIA_LABELS[media.kind];
  const where =
    media.kind === 'video'
      ? `動画の部品か、グリーンバックのキャラクターの file に "${media.file}"`
      : `キャラクターの voice に "${media.file}"`;
  return `${label}がアップロードされました（ファイル名 ${media.file}、${Math.round(media.seconds)} 秒）。この質問の用途に、${where} を指定して使ってください。`;
}

/** 動画・声のカードからアップロードしたときの、吹き出しと質問の回答に出す文 */
export function mediaBubble(media: UploadedMedia): string {
  return `${MEDIA_LABELS[media.kind]}をアップロードしました（${Math.round(media.seconds)} 秒）`;
}

/** 画像のカードからアップロードしたときの、吹き出しと質問の回答に出す文 */
export function uploadBubble(image: UploadedImage): string {
  return `画像をアップロードしました（${image.width}×${image.height}）`;
}

/** 画像のカードからのアップロードが、いま出ている画像のカードへの回答かを確かめる */
export function imageQuestionFor(record: ProjectRecord, questionId: string): Question {
  const question = record.pendingQuestion;
  if (question === null || question.id !== questionId || !question.image) {
    throw new TurnInputError('この質問にはもう答えられません');
  }
  return question;
}

/**
 * 保留中の質問の答え（と同じ返答の他のツールの結果）を先頭に付けて、ユーザーのメッセージの中身にする。
 * shown は画面の質問に出す回答（Claude に渡す文と違うとき）
 */
function takePending(
  record: ProjectRecord,
  answer: string,
  shown = answer,
): BetaContentBlockParam[] {
  if (record.pendingToolUseId === null) return [];
  const blocks: BetaContentBlockParam[] = [
    ...record.pendingToolResults,
    { type: 'tool_result', tool_use_id: record.pendingToolUseId, content: answer },
  ];
  const item = record.timeline.findLast((t) => t.kind === 'question');
  if (item?.kind === 'question' && answer !== UNANSWERED) item.answer = shown;
  record.pendingQuestion = null;
  record.pendingToolUseId = null;
  record.pendingToolResults = [];
  return blocks;
}

const textBlocks = (texts: string[]): BetaContentBlockParam[] =>
  texts.map((text) => ({ type: 'text', text }));

function userBlocks(record: ProjectRecord, input: TurnInput): BetaContentBlockParam[] {
  switch (input.kind) {
    case 'start':
      if (record.history.length > 0) throw new TurnInputError('会話はもう始まっています');
      return textBlocks(startTexts(record));
    case 'text': {
      const text = input.text.trim();
      if (text.length === 0) throw new TurnInputError('メッセージが空です');
      record.timeline.push({ kind: 'user', text });
      record.typedTexts.push(text);
      // 質問が出ているときの自由な書き込みは、その質問への答えとして渡す
      if (record.pendingToolUseId !== null) return takePending(record, text);
      return [{ type: 'text', text }];
    }
    case 'answer': {
      const question = record.pendingQuestion;
      if (question === null || question.id !== input.questionId) {
        throw new TurnInputError('この質問にはもう答えられません');
      }
      const answer = resolveAnswer(question, input, record.config);
      if (!answer.ok) throw new TurnInputError(answer.error);
      record.timeline.push({ kind: 'user', text: answer.shown });
      record.typedTexts.push(...typedAnswerTexts(input));
      return takePending(record, answer.sent, answer.shown);
    }
    case 'upload': {
      const { image, questionId } = input;
      if (questionId !== null) {
        const question = imageQuestionFor(record, questionId);
        const bubble = uploadBubble(image);
        record.timeline.push({ kind: 'user', text: bubble });
        return takePending(
          record,
          uploadAnswer(image, cardPurpose(question), record.finishing),
          bubble,
        );
      }
      record.timeline.push({ kind: 'notice', text: uploadNotice(image) });
      return [...takePending(record, UNANSWERED), { type: 'text', text: uploadMessage(image) }];
    }
    case 'media': {
      imageQuestionFor(record, input.questionId);
      const bubble = mediaBubble(input.media);
      record.timeline.push({ kind: 'user', text: bubble });
      return takePending(record, mediaAnswer(input.media), bubble);
    }
    case 'edit': {
      record.timeline.push({ kind: 'user', text: editBubble(input.target) });
      const text = editMessage(input.target, input.before, input.config, input.version);
      return [...takePending(record, UNANSWERED), { type: 'text', text }];
    }
    case 'restore': {
      record.timeline.push({ kind: 'user', text: restoreBubble(input.from) });
      const text = restoreMessage(input.from, input.before, input.config, input.version);
      return [...takePending(record, UNANSWERED), { type: 'text', text }];
    }
    case 'retry':
      if (!record.needsRetry) throw new TurnInputError('やり直す返答はありません');
      return [];
  }
}

/**
 * この送信の発言をまとめて入れる、会話の最後のユーザーの発言（まとめないなら undefined）。
 * 失敗した送信の発言や、断られた後に残したツールの結果に続けて送ると、API は同じ役の発言の連続を受け付けないためまとめる
 */
function mergeTarget(record: ProjectRecord) {
  const last = record.history.at(-1);
  return last?.role === 'user' ? last : undefined;
}

/** 失敗した送信の中で、書き出しに失敗したまま Claude が文で答えた所（UNMADE_NOTE のある発言。無ければ -1） */
function answeredAt(record: ProjectRecord): number {
  return record.history.findLastIndex(
    ({ role, content }) =>
      role === 'user' &&
      (content as BetaContentBlockParam[]).some((b) => b.type === 'text' && b.text === UNMADE_NOTE),
  );
}

/** この送信の発言を会話に足す。まとめる先（mergeTarget）があればそこへ、無ければ新しい発言として足す */
function appendUser(record: ProjectRecord, blocks: BetaContentBlockParam[]): void {
  const last = mergeTarget(record);
  if (last) {
    (last.content as BetaContentBlockParam[]).push(...blocks);
    return;
  }
  // 再送では足す中身が無い（中身の無い発言は API が受け付けない）
  if (blocks.length === 0) return;
  record.history.push({ role: 'user', content: blocks });
}

/**
 * この送信の返答では質問させないか。record は送信を入れる前のプロジェクト（「残りはお任せ」・書いた文から作りきる）。
 * 再送では、失敗した送信のときのまま続ける（docs/specs/chat-leave-rest.md の R5・start-from-idea.md の R5）
 */
export function isFinishing(record: ProjectRecord, input: TurnInput): boolean | undefined {
  if (input.kind === 'retry') return record.finishing;
  if (makesFromIdea(record, input)) return true;
  return input.kind === 'answer' ? input.finish : undefined;
}

type ToolOutcome = {
  result: BetaToolResultBlockParam;
  configError: boolean;
};

async function runTool(
  record: ProjectRecord,
  block: BetaToolUseBlock,
  deps: AgentDeps,
): Promise<ToolOutcome> {
  const fail = (content: string, configError = false): ToolOutcome => ({
    result: { type: 'tool_result', tool_use_id: block.id, content, is_error: true },
    configError,
  });
  if (block.name === SET_AR_CONFIG || block.name === SET_IMAGE_TRACKING_CONFIG) {
    const outcome = await setConfig(record, block.name, block.input, deps.publish);
    if (!outcome.ok) return fail(outcome.text, true);
    return {
      result: { type: 'tool_result', tool_use_id: block.id, content: outcome.text },
      configError: false,
    };
  }
  return fail(`知らないツールです: ${block.name}`);
}

function requestParams(record: ProjectRecord): BetaMessageCreateParamsNonStreaming {
  return {
    model: MODEL,
    max_tokens: 16000,
    system: SYSTEM_PROMPT,
    tools: TOOLS,
    messages: record.history,
    thinking: { type: 'adaptive' },
    output_config: { effort: 'medium' },
    cache_control: { type: 'ephemeral' },
  };
}

/**
 * 断られた返答と、それを招いた発言を会話から外す。残すと次の依頼も同じ文脈で断られる。
 * こちらが作った文（開始・アップロードの知らせ）とツールの結果は残し、質問への答えは「答えなかった」に置き換える
 * （画像のカードから送った画像は保存済みで用途も決まっているので、答えのまま残す）。
 * Claude がこの送信の中でツールを呼んだ発言は残すので、その前の発言は消さずに「取り消した」印に置き換える。
 * 範囲は送信の始まりに保存した位置で決める（会話の形から推し量ると、前の送信まで外してしまうことがある）
 */
function dropRefused(record: ProjectRecord, start: SendStart, kept: boolean): void {
  if (kept) record.history.pop();
  const { from, answerId } = start;
  const uploadNotes = new Set(record.uploads.map(uploadMessage));
  const ours = (text: string) =>
    uploadNotes.has(text) || isStartMessage(text) || isEditMessage(text) || text === UNMADE_NOTE;
  // 画像・動画・声のカードへのアップロードは、保存済みで用途も決まっているので、答えとして残す
  const uploaded = new Set<unknown>([
    ...record.uploads.flatMap((u) => [
      uploadAnswer(u, 'lp'),
      uploadAnswer(u, 'background'),
      uploadAnswer(u, 'target'),
      uploadAnswer(u, 'target', true),
    ]),
    ...record.media.map(mediaAnswer),
  ]);
  let keptAnswer = false;
  const withdrawn: BetaContentBlockParam = { type: 'text', text: WITHDRAWN };
  for (const message of record.history.slice(from)) {
    if (message.role !== 'user') continue;
    // 発言はいつもブロックの配列で保存している
    const content = (message.content as BetaContentBlockParam[]).flatMap(
      (block): BetaContentBlockParam[] => {
        // 手で編集した・前の内容に戻した知らせも、書き出し済みの事実を伝えるこちらの文なので残す
        if (block.type === 'text') {
          return ours(block.text) ? [block] : [];
        }
        if (block.type === 'tool_result' && block.tool_use_id === answerId) {
          if (uploaded.has(block.content)) {
            keptAnswer = true;
            return [block];
          }
          return [{ ...block, content: UNANSWERED }];
        }
        return [block];
      },
    );
    message.content = content.length > 0 ? content : [withdrawn];
  }
  // 画面の質問も、答えずに先へ進んだものとして表示する
  const item = record.timeline.findLast((t) => t.kind === 'question' && t.question.id === answerId);
  if (item?.kind === 'question' && !keptAnswer) item.answer = null;
  // 最後が取り消した発言だけなら、返答を待つ発言として残す意味は無い
  const last = record.history.at(-1);
  if (last?.role === 'user' && JSON.stringify(last.content) === JSON.stringify([withdrawn])) {
    record.history.pop();
  }
}

function failTurn(record: ProjectRecord, text: string): ProjectRecord {
  record.timeline.push({ kind: 'error', text });
  record.needsRetry = true;
  return record;
}

/**
 * ユーザーの入力を 1 つ受け取り、Claude が質問を出すか返答を終えるまで会話を進める。
 * 渡したプロジェクトは変えず、進めた後のプロジェクトを返す（保存は呼び出し側）
 */
export async function runTurn(
  original: ProjectRecord,
  input: TurnInput,
  deps: AgentDeps,
): Promise<ProjectRecord> {
  const record = structuredClone(original);
  // 失敗した送信の続き（再送や、続けて送った発言）は、同じ送信として最初の位置を使い続ける
  if (record.needsRetry && record.sendStart) {
    // ただし、Claude が文で答えた後の新しい発言は、断られても、読み終えたその前の発言まで外さない
    const at = input.kind === 'retry' ? -1 : answeredAt(record);
    if (at > record.sendStart.from) record.sendStart = { from: at, answerId: null };
  } else {
    // appendUser と同じ決まりで、この送信の発言が前の発言にまとめて入るかを決める
    const from = mergeTarget(record) ? record.history.length - 1 : record.history.length;
    record.sendStart = { from, answerId: record.pendingToolUseId };
  }
  const start = record.sendStart;
  const missed = missedStart(record, input, record.history.length > 0);
  record.finishing = isFinishing(original, input);
  const blocks = userBlocks(record, input);
  appendUser(record, missed === null ? blocks : [...textBlocks(missed), ...blocks]);
  await deps.checkpoint?.({ ...record, needsRetry: true });
  record.needsRetry = false;
  const publishedBefore = record.publishedVersion;
  const timelineFrom = record.timeline.length;
  // 成功で終わる回だけ、書き出していれば最後の発言に印を付ける
  const succeed = () => {
    if (declined) {
      record.timeline.push({ kind: 'assistant', text: closingText(record.timeline) });
    }
    record.timeline = withHiddenReply(
      record.timeline,
      timelineFrom,
      hidden,
      record.publishedVersion > publishedBefore,
    );
    if (record.publishedVersion > publishedBefore) {
      const changes = publishedChanges(original, record.config);
      record.timeline = markPublished(record.timeline, timelineFrom, changes);
    }
    return record;
  };
  let wrote = false;
  let hidden = false;
  // 残りを任された返答で質問を断り、その後まだ文が無い
  let declined = false;
  // 書き出しの失敗を理由に質問を断った
  let askedOnFailure = false;
  // 最後に失敗した書き出しの後に、まだ文が無い
  let unexplained = false;
  // 最後の書き出しが誤りで失敗したまま
  let configFailed = false;

  const deadline = AbortSignal.timeout(deps.turnTimeoutMs ?? TURN_TIMEOUT_MS);
  let configErrors = 0;
  for (let call = 0; call < MAX_CALLS_PER_TURN; call++) {
    if (deadline.aborted) return failTurn(record, MESSAGES.failed);
    let response: BetaMessage;
    try {
      response = await deps.createMessage(requestParams(record), deadline);
    } catch (error) {
      console.error(error);
      const noCredentials =
        error instanceof CredentialsError || error instanceof AuthenticationError;
      return failTurn(record, noCredentials ? MESSAGES.credentials : MESSAGES.failed);
    }
    // 断られた・途中で切れた返答も料金はかかるので、受け取った返答はすべて足す
    record.usage = addUsage(record.usage, usageFromApi(response.usage));
    // 途中で切れた返答はツールの呼び出しが壊れているので、会話に入れずにやり直してもらう
    if (response.stop_reason === 'max_tokens') return failTurn(record, MESSAGES.failed);

    // 思考のブロックも含めて、返答の中身をそのまま会話に残す（次の依頼で一緒に送る必要がある）。
    // 中身の無い返答は API が受け付けないので残さない
    const kept = response.content.length > 0;
    if (kept) {
      record.history.push({
        role: 'assistant',
        content: response.content as BetaContentBlockParam[],
      });
    }
    const { said, hidden: hid, shown } = assistantText(response.content);
    if (shown.length > 0) record.timeline.push({ kind: 'assistant', text: shown });
    if (said) wrote = true;
    // 英語だけで隠した文は、画面には出ていない
    if (shown.length > 0) {
      declined = false;
      unexplained = false;
    }
    if (hid) hidden = true;
    if (response.stop_reason === 'refusal') {
      dropRefused(record, start, kept);
      record.timeline.push({ kind: 'error', text: MESSAGES.refusal });
      return record;
    }

    const results: BetaToolResultBlockParam[] = [];
    let questionId: string | null = null;
    const configBefore = record.config;
    // この返答の最後の書き出しが失敗したまま（configFailed は前の返答の失敗も含む）
    let unreadFailure = false;
    for (const block of response.content) {
      if (block.type !== 'tool_use') continue;
      if (block.name === ASK_USER) {
        const refuse = (content: string) =>
          results.push({ type: 'tool_result', tool_use_id: block.id, is_error: true, content });
        const parsed = questionId === null ? parseQuestion(block.id, block.input) : null;
        const barred =
          record.finishing && questionId === null ? refuseQuestion(record, parsed) : null;
        if (barred !== null) {
          refuse(barred);
          declined = true;
          continue;
        }
        const unread =
          questionId === null ? readFirst(configBefore, record.config, unreadFailure) : null;
        if (unread !== null) {
          refuse(unread);
          if (unreadFailure) askedOnFailure = true;
          continue;
        }
        if (parsed === null) {
          refuse(questionId === null ? BAD_QUESTION : '1 回の返答で出せる質問は 1 つだけです。');
          continue;
        }
        const mismatch = refuseSeason(parsed, record.config);
        if (mismatch !== null) {
          refuse(mismatch);
          continue;
        }
        // 並べ方の断りは質問の文の終わりで見分けるので、最後に足す（layoutMove.ts）
        const question = tellLayoutMove(tellSeason(parsed, record.config), record.config);
        questionId = question.id;
        declined = false;
        record.pendingQuestion = question;
        record.timeline.push({ kind: 'question', question, answer: null });
        continue;
      }
      const outcome = await runTool(record, block, deps);
      results.push(outcome.result);
      configFailed = outcome.configError;
      unreadFailure = outcome.configError;
      if (outcome.configError) {
        configErrors += 1;
        unexplained = true;
      }
    }

    if (questionId !== null) {
      record.pendingToolUseId = questionId;
      record.pendingToolResults = results;
      return succeed();
    }
    if (results.length === 0) {
      const published = record.publishedVersion > publishedBefore;
      // 質問を断った回は、断る前の文を仕上がりの説明とは数えない。書き出しの誤りが残っていれば失敗にする
      // 書いた文から作りきる返答では、書き出せていないのに「作りました」という文で終わっても失敗にする
      const unmade =
        record.finishing === true && record.config === null && (declined || configFailed);
      const unfixed = unmade || (configFailed && (declined || (askedOnFailure && unexplained)));
      if (!unfixed && (declined || published || wrote)) {
        // 思考だけ・空白だけの返答は、会話に残すと次の依頼を API が受け付けない
        if (kept && !said) record.history.pop();
        return succeed();
      }
      if (unmade && said) {
        // 画面に出た文は会話に残し、続きの文で答えても通じるようにする（最後が Claude の発言だと再送を API が受け付けない）
        record.history.push({ role: 'user', content: textBlocks([UNMADE_NOTE]) });
        return failTurn(record, MESSAGES.failed);
      }
      // 文も質問も書き出しも無いまま終わった。空の返答は会話から外し、同じ依頼を再送できるようにする
      if (kept) record.history.pop();
      return failTurn(record, MESSAGES.failed);
    }
    record.history.push({ role: 'user', content: results });
    if (configErrors > MAX_CONFIG_ERRORS) return failTurn(record, MESSAGES.config);
  }
  return failTurn(record, MESSAGES.failed);
}
