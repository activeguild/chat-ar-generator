import { AuthenticationError, CredentialsError } from '@anthropic-ai/sdk';
import type {
  BetaContentBlockParam,
  BetaMessage,
  MessageCreateParamsNonStreaming as BetaMessageCreateParamsNonStreaming,
  BetaToolResultBlockParam,
  BetaToolUseBlock,
} from '@anthropic-ai/sdk/resources/beta';
import { type Ar360Config, parseAr360Config } from '../ar360/config';
import { checkImages, LP_IMAGE_LIMITS, withinLimits } from '../ar360/images';
import type { ProjectRecord, SendStart } from '../projects/store';
import type { Question, UploadedImage } from '../projects/types';
import { addUsage, usageFromApi } from '../projects/usage';
import { formatAnswer } from './a2ui';
import { type EditTarget, editBubble, editMessage, isEditMessage } from './edit';
import { repairMojibake, repairStrings } from './mojibake';
import { START_MESSAGE, SYSTEM_PROMPT } from './prompt';
import { ASK_USER, parseQuestion, QUESTION_ERRORS, SET_AR_CONFIG, TOOLS } from './tools';

export const MODEL = 'claude-opus-5-5';
/** 1 回の送信で Claude に返して直させる、set_ar_config と ask_user の形の誤りの合計の上限（R6） */
export const MAX_TOOL_ERRORS = 4;
export const MAX_CALLS_PER_TURN = 10;
/** 1 回の送信の処理全体（Claude への依頼の再試行・ツールの呼び出しを含む）の上限 */
export const TURN_TIMEOUT_MS = 120_000;

export const MESSAGES = {
  credentials:
    'Claude API の認証情報が設定されていません。`ant auth login` を実行するか `.env.local` に `ANTHROPIC_API_KEY` を設定してください',
  failed: '返答を受け取れませんでした。もう一度送ってください',
  config: 'AR の設定を作れませんでした。もう一度送ってください',
  question: '質問を作れませんでした。もう一度送ってください',
  refusal: 'この依頼には応えられませんでした。内容を変えて送ってください',
} as const;

/** 誤りが上限に達して打ち切った返答で、実行しなかったツールの呼び出しに返す結果 */
export const TOOL_SKIPPED = '誤りが上限に達したため実行しませんでした';

export type TurnInput =
  | { kind: 'start' }
  | { kind: 'text'; text: string }
  | { kind: 'answer'; questionId: string; choices: string[]; text: string }
  /** questionId は画像のカードから送ったときの質問の ID。チャット欄の「画像を添付」からなら null */
  | { kind: 'upload'; image: UploadedImage; questionId: string | null }
  /** 編集画面で手で編集して確定した。設定は書き出し済みで、version はその版。before は編集前の設定 */
  | {
      kind: 'edit';
      target: EditTarget;
      before: Ar360Config | null;
      config: Ar360Config;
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
  publish: (config: Ar360Config) => Promise<void>;
  /** Claude に送る前に、発言を入れたプロジェクトを保存する（サーバーが止まっても発言が残り、再送できる） */
  checkpoint?: (record: ProjectRecord) => Promise<void>;
};

/** 入力がいまの会話の状態と合わない（画面からは送れない形）。route が 400 にする */
export class TurnInputError extends Error {}

export const UNANSWERED = '（ユーザーはこの質問には答えず、次のメッセージを送りました）';
/** 断られた発言の代わりに会話に置く文（ツールの呼び出しの前にあった発言は、消すと会話の形が崩れる） */
export const WITHDRAWN = '（ユーザーはこの発言を取り消しました）';

const MB = 1024 * 1024;

function formatBytes(bytes: number): string {
  return bytes < MB ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / MB).toFixed(1)} MB`;
}

/** チャット欄からアップロードしたことを Claude に伝える文（API と Claude Code の両方の経路で使う）。用途は Claude が聞く */
export function uploadMessage(image: UploadedImage): string {
  const { file, width, height } = image;
  const shape =
    width === height * 2
      ? '横:縦が 2:1 なので 360 度背景に使えます。'
      : '横:縦が 2:1 ではないので、360 度背景にするとゆがみます。';
  const lp = withinLimits(image, LP_IMAGE_LIMITS)
    ? ''
    : 'この画像は LP の上限（5 MB 以下・4096×4096 画素以下）を超えるので、LP には使えません。';
  return `ユーザーがチャット欄から画像をアップロードしました（ファイル名 ${file}、${width}×${height}、${formatBytes(image.bytes)}）。${shape}用途（360 度背景にするか・LP に使うか・使わないか）を ask_user で確認してから使ってください。360 度背景なら background を { "type": "image", "file": "${file}" }、LP なら lp の image・logo の部品や背景の file に "${file}" を指定します。${lp}`;
}

/** タイムラインに出す、チャット欄からアップロードしたことの知らせ */
export function uploadNotice(image: UploadedImage): string {
  return `画像（${image.width}×${image.height}）をアップロードしました`;
}

/** 画像のカードからアップロードしたときの、Claude への回答 */
export function uploadAnswer(image: UploadedImage): string {
  return `画像がアップロードされました（ファイル名 ${image.file}、${image.width}×${image.height}）。この質問の用途に、file に "${image.file}" を指定して使ってください。`;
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

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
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

function userBlocks(record: ProjectRecord, input: TurnInput): BetaContentBlockParam[] {
  switch (input.kind) {
    case 'start':
      if (record.history.length > 0) throw new TurnInputError('会話はもう始まっています');
      return [{ type: 'text', text: START_MESSAGE }];
    case 'text': {
      const text = input.text.trim();
      if (text.length === 0) throw new TurnInputError('メッセージが空です');
      record.timeline.push({ kind: 'user', text });
      // 質問が出ているときの自由な書き込みは、その質問への答えとして渡す
      if (record.pendingToolUseId !== null) return takePending(record, text);
      return [{ type: 'text', text }];
    }
    case 'answer': {
      const question = record.pendingQuestion;
      if (question === null || question.id !== input.questionId) {
        throw new TurnInputError('この質問にはもう答えられません');
      }
      const formatted = formatAnswer(question, input);
      if (!formatted.ok) throw new TurnInputError(formatted.error);
      const answer = formatted.text;
      record.timeline.push({ kind: 'user', text: answer });
      return takePending(record, answer);
    }
    case 'upload': {
      const { image, questionId } = input;
      if (questionId !== null) {
        imageQuestionFor(record, questionId);
        const bubble = uploadBubble(image);
        record.timeline.push({ kind: 'user', text: bubble });
        return takePending(record, uploadAnswer(image), bubble);
      }
      record.timeline.push({ kind: 'notice', text: uploadNotice(image) });
      return [...takePending(record, UNANSWERED), { type: 'text', text: uploadMessage(image) }];
    }
    case 'edit': {
      record.timeline.push({ kind: 'user', text: editBubble(input.target) });
      const text = editMessage(input.target, input.before, input.config, input.version);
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

/** 設定が指す画像に誤り（未アップロード・LP の上限超え）があれば、Claude に返す誤りの文。問題なければ null */
export function imageError(config: Ar360Config, uploads: UploadedImage[]): string | null {
  const errors = checkImages(config, uploads);
  return errors.length === 0 ? null : `設定に誤りがあります:\n${errors.join('\n')}`;
}

type ToolOutcome = { result: BetaToolResultBlockParam; configError: boolean };

async function runTool(
  record: ProjectRecord,
  block: BetaToolUseBlock,
  deps: AgentDeps,
): Promise<ToolOutcome> {
  const fail = (content: string, configError = false): ToolOutcome => ({
    result: { type: 'tool_result', tool_use_id: block.id, content, is_error: true },
    configError,
  });
  if (block.name === SET_AR_CONFIG) {
    const parsed = parseAr360Config(repairStrings(block.input));
    if (!parsed.ok) return fail(`設定に誤りがあります:\n${parsed.errors.join('\n')}`, true);
    const config = parsed.config;
    const missing = imageError(config, record.uploads);
    if (missing !== null) return fail(missing, true);
    try {
      await deps.publish(config);
    } catch (error) {
      console.error(error);
      return fail(`書き出せませんでした: ${errorMessage(error)}`, true);
    }
    record.config = config;
    record.title = config.title;
    record.publishedVersion += 1;
    return {
      result: {
        type: 'tool_result',
        tool_use_id: block.id,
        content: `書き出しました（バージョン ${record.publishedVersion}）。ユーザーの画面のプレビューが更新されました。`,
      },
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
  const ours = new Set([START_MESSAGE, ...record.uploads.map(uploadMessage)]);
  // 画像のカードへのアップロードは、画像が保存済みで用途も決まっているので、答えとして残す
  const uploaded = new Set<unknown>(record.uploads.map(uploadAnswer));
  let keptAnswer = false;
  const withdrawn: BetaContentBlockParam = { type: 'text', text: WITHDRAWN };
  for (const message of record.history.slice(from)) {
    if (message.role !== 'user') continue;
    // 発言はいつもブロックの配列で保存している
    const content = (message.content as BetaContentBlockParam[]).flatMap(
      (block): BetaContentBlockParam[] => {
        // 手で編集した知らせも、書き出し済みの事実を伝えるこちらの文なので残す
        if (block.type === 'text') {
          return ours.has(block.text) || isEditMessage(block.text) ? [block] : [];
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

/** 誤りの上限で打ち切った返答が出していた質問を取り下げる（打ち切りの文言と質問のカードを同時に出さない） */
export function withdrawQuestion(record: ProjectRecord): void {
  const id = record.pendingQuestion?.id;
  record.timeline = record.timeline.filter((t) => !(t.kind === 'question' && t.question.id === id));
  record.pendingQuestion = null;
  record.pendingToolUseId = null;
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
  if (!(record.needsRetry && record.sendStart)) {
    // appendUser と同じ決まりで、この送信の発言が前の発言にまとめて入るかを決める
    const from = mergeTarget(record) ? record.history.length - 1 : record.history.length;
    record.sendStart = { from, answerId: record.pendingToolUseId };
  }
  const start = record.sendStart;
  appendUser(record, userBlocks(record, input));
  await deps.checkpoint?.({ ...record, needsRetry: true });
  record.needsRetry = false;
  const publishedBefore = record.publishedVersion;
  let wrote = false;

  const deadline = AbortSignal.timeout(deps.turnTimeoutMs ?? TURN_TIMEOUT_MS);
  let toolErrors = 0;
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
    const text = response.content
      .flatMap((b) => (b.type === 'text' ? [repairMojibake(b.text).trim()] : []))
      .filter((t) => t.length > 0)
      .join('\n');
    if (text.length > 0) {
      record.timeline.push({ kind: 'assistant', text });
      wrote = true;
    }
    if (response.stop_reason === 'refusal') {
      dropRefused(record, start, kept);
      record.timeline.push({ kind: 'error', text: MESSAGES.refusal });
      return record;
    }

    const results: BetaToolResultBlockParam[] = [];
    let questionId: string | null = null;
    // 誤りが上限を超えたら、その時点で打ち切ったときに出す文言（Claude Code の経路と同じく返答の途中で止める）
    let gaveUp: string | null = null;
    for (const block of response.content) {
      if (block.type !== 'tool_use') continue;
      if (gaveUp !== null) {
        // 会話の中の tool_use にはすべて結果が要る（欠けると次の依頼を API が受け付けない）
        results.push({
          type: 'tool_result',
          tool_use_id: block.id,
          is_error: true,
          content: TOOL_SKIPPED,
        });
        continue;
      }
      if (block.name === ASK_USER) {
        if (questionId !== null) {
          // 1 つ目の質問で返答は終わるので、回数には数えない
          results.push({
            type: 'tool_result',
            tool_use_id: block.id,
            is_error: true,
            content: QUESTION_ERRORS.oneQuestion,
          });
          continue;
        }
        const question = parseQuestion(block.id, repairStrings(block.input));
        if (question === null) {
          results.push({
            type: 'tool_result',
            tool_use_id: block.id,
            is_error: true,
            content: QUESTION_ERRORS.badQuestion,
          });
          if (++toolErrors > MAX_TOOL_ERRORS) gaveUp = MESSAGES.question;
          continue;
        }
        questionId = question.id;
        record.pendingQuestion = question;
        record.timeline.push({ kind: 'question', question, answer: null });
        continue;
      }
      const outcome = await runTool(record, block, deps);
      results.push(outcome.result);
      if (outcome.configError && ++toolErrors > MAX_TOOL_ERRORS) gaveUp = MESSAGES.config;
    }
    if (gaveUp !== null) {
      if (questionId !== null) {
        // 質問の結果は回答と一緒に後から返すので、打ち切ったときにだけ、呼び出しの順の位置に入れる
        const at = response.content
          .filter((b) => b.type === 'tool_use')
          .findIndex((b) => b.id === questionId);
        results.splice(at, 0, {
          type: 'tool_result',
          tool_use_id: questionId,
          is_error: true,
          content: TOOL_SKIPPED,
        });
        withdrawQuestion(record);
      }
      record.history.push({ role: 'user', content: results });
      return failTurn(record, gaveUp);
    }

    if (questionId !== null) {
      record.pendingToolUseId = questionId;
      record.pendingToolResults = results;
      return record;
    }
    if (results.length === 0) {
      if (wrote || record.publishedVersion > publishedBefore) return record;
      // 文も質問も書き出しも無いまま終わった。空の返答は会話から外し、同じ依頼を再送できるようにする
      if (kept) record.history.pop();
      return failTurn(record, MESSAGES.failed);
    }
    record.history.push({ role: 'user', content: results });
  }
  return failTurn(record, MESSAGES.failed);
}
