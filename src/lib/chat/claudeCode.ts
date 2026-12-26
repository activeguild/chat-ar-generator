import { randomUUID } from 'node:crypto';
import type * as ClaudeAgentSdk from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import type { ArConfig } from '../ar/config';
import { Ar360ConfigSchema } from '../ar360/config';
import { cardPurpose } from '../ar360/images';
import type { ProjectRecord } from '../projects/store';
import type { Question, Usage } from '../projects/types';
import { addUsage, EMPTY_USAGE, maxUsage, usageFromApi } from '../projects/usage';
import { typedAnswerTexts } from './a2ui';
import {
  imageQuestionFor,
  isFinishing,
  MAX_CALLS_PER_TURN,
  MAX_CONFIG_ERRORS,
  MESSAGES,
  MODEL,
  mediaAnswer,
  mediaBubble,
  TURN_TIMEOUT_MS,
  type TurnInput,
  TurnInputError,
  uploadAnswer,
  uploadBubble,
  uploadMessage,
  uploadNotice,
} from './agent';
import { assistantText, withHiddenReply } from './assistantText';
import { editBubble, editMessage, restoreBubble, restoreMessage, unheardEdit } from './edit';
import { closingText, refuseQuestion, resolveAnswer } from './finish';
import { tellLayoutMove } from './layoutMove';
import { SYSTEM_PROMPT } from './prompt';
import { markPublished, publishedChanges } from './published';
import { readFirst } from './readFirst';
import { refuseSeason, tellSeason } from './seasonNotice';
import { type ConfigTool, setConfig } from './setConfig';
import { fromIdea, heardStart, missedStart, startTexts } from './start';
import {
  ASK_USER,
  BAD_QUESTION,
  ImageTrackingInput,
  parseQuestion,
  QuestionInput,
  SET_AR_CONFIG,
  SET_IMAGE_TRACKING_CONFIG,
  TOOLS,
} from './tools';

/**
 * 手元にインストールした Claude Code（ログイン中のアカウント）を通して会話を進める経路。
 * 開発者本人のローカル開発専用（claude.ai のログインを他人向けの製品で使わせることは認められていない）
 */
export type ClaudeCodeSdk = Pick<typeof ClaudeAgentSdk, 'query' | 'tool' | 'createSdkMcpServer'>;

export type ClaudeCodeDeps = {
  sdk: ClaudeCodeSdk;
  publish: (config: ArConfig) => Promise<void>;
  /** Claude Code に送る前に、発言を入れたプロジェクトを保存する（サーバーが止まっても発言が残り、再送できる） */
  checkpoint?: (record: ProjectRecord) => Promise<void>;
  /** Claude Code を動かすフォルダ。会話はこのフォルダに結びついて保存され、resume でも同じフォルダが要る */
  workDir: string;
  /** Claude Code に渡す環境変数（既定は process.env） */
  env?: Record<string, string | undefined>;
  /** テストで短くするためのもの。既定は TURN_TIMEOUT_MS */
  turnTimeoutMs?: number;
};

const SERVER = 'ar';

export const CLAUDE_CODE_TOOLS = {
  askUser: `mcp__${SERVER}__${ASK_USER}`,
  setArConfig: `mcp__${SERVER}__${SET_AR_CONFIG}`,
  setImageTrackingConfig: `mcp__${SERVER}__${SET_IMAGE_TRACKING_CONFIG}`,
} as const;

const CONFIG_TOOLS = new Set<string>([
  CLAUDE_CODE_TOOLS.setArConfig,
  CLAUDE_CODE_TOOLS.setImageTrackingConfig,
]);

export const CLAUDE_CODE_PROMPT = `${SYSTEM_PROMPT}

## この環境の道具
- ask_user・set_ar_config・set_image_tracking_config 以外の道具（ファイルの読み書き・コマンドの実行・Web の取得など）は使えません
- ask_user を呼んだら、その返答はそこで終わります。ユーザーの回答は次のメッセージで届きます。1 回の返答で ask_user は 1 回だけ、最後に呼んでください`;

export const CLAUDE_CODE_MESSAGES = {
  credentials:
    'Claude Code を使えませんでした。ターミナルで `claude` を実行してログインしてから、再送してください',
} as const;

const ASKED = '質問を画面に出しました。ユーザーの回答は次のメッセージで届きます。';
const ONE_QUESTION = '1 回の返答で出せる質問は 1 つだけです。';
const AUTH_ERRORS = new Set(['authentication_failed', 'oauth_org_not_allowed']);

type ToolResult = { content: { type: 'text'; text: string }[]; isError?: boolean };
const ok = (text: string): ToolResult => ({ content: [{ type: 'text', text }] });
const error = (text: string): ToolResult => ({ content: [{ type: 'text', text }], isError: true });

function answerPrompt(question: Question, answer: string): string {
  // まとめた質問の回答は「見出し: 答え」の行の並びなので、前置きの後で改行する
  const separator = question.parts === undefined ? ' ' : '\n';
  return `質問「${question.text}」への回答:${separator}${answer}`;
}

/** 保留中の質問への回答を記録して、質問を閉じる。回答しなかったときは answer を null のままにする */
function closeQuestion(record: ProjectRecord, answer: string | null): Question | null {
  const question = record.pendingQuestion;
  if (question === null) return null;
  const item = record.timeline.findLast((t) => t.kind === 'question');
  // 保留中の質問の answer は null なので、回答しなかったときはそのまま null が残る
  if (item?.kind === 'question') item.answer = answer;
  record.pendingQuestion = null;
  record.pendingToolUseId = null;
  return question;
}

/** 出ている質問を答えずに閉じ、そのことを Claude に伝える前置き（質問が無ければ空） */
function skipNote(record: ProjectRecord): string {
  const skipped = closeQuestion(record, null);
  return skipped === null
    ? ''
    : `（ユーザーは質問「${skipped.text}」には答えず、次のメッセージを送りました）\n`;
}

/** 入力をタイムラインに記録し、Claude Code に送る文を返す */
function promptFor(record: ProjectRecord, input: TurnInput): string {
  switch (input.kind) {
    case 'start':
      if (record.sessionId !== null) throw new TurnInputError('会話はもう始まっています');
      return startTexts(record).join('\n\n');
    case 'text': {
      const text = input.text.trim();
      if (text.length === 0) throw new TurnInputError('メッセージが空です');
      record.timeline.push({ kind: 'user', text });
      record.typedTexts.push(text);
      const question = closeQuestion(record, text);
      return question === null ? text : answerPrompt(question, text);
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
      closeQuestion(record, answer.shown);
      return answerPrompt(question, answer.sent);
    }
    case 'upload': {
      const { image, questionId } = input;
      if (questionId !== null) {
        const question = imageQuestionFor(record, questionId);
        const bubble = uploadBubble(image);
        record.timeline.push({ kind: 'user', text: bubble });
        closeQuestion(record, bubble);
        return answerPrompt(question, uploadAnswer(image, cardPurpose(question), record.finishing));
      }
      record.timeline.push({ kind: 'notice', text: uploadNotice(image) });
      return `${skipNote(record)}${uploadMessage(image)}`;
    }
    case 'media': {
      const question = imageQuestionFor(record, input.questionId);
      const bubble = mediaBubble(input.media);
      record.timeline.push({ kind: 'user', text: bubble });
      closeQuestion(record, bubble);
      return answerPrompt(question, mediaAnswer(input.media));
    }
    case 'edit':
      record.timeline.push({ kind: 'user', text: editBubble(input.target) });
      return `${skipNote(record)}${editMessage(input.target, input.before, input.config, input.version)}`;
    case 'restore':
      record.timeline.push({ kind: 'user', text: restoreBubble(input.from) });
      return `${skipNote(record)}${restoreMessage(input.from, input.before, input.config, input.version)}`;
    case 'retry':
      if (!record.needsRetry || record.retryPrompt === null) {
        throw new TurnInputError('やり直す返答はありません');
      }
      // 前の版は、質問を出した後に失敗すると質問を残した。やり直すとまた聞かれるので、答えの無いまま閉じる
      return `${skipNote(record)}${record.retryPrompt}`;
  }
}

/**
 * 失敗した送信を「再送」せずに別の発言を送ると、再送用の内容は置き換わる。そこに編集・戻した知らせがあれば伝え直す文
 * （再送と、設定を丸ごと伝える知らせには要らない）
 */
function lostEdit(record: ProjectRecord, input: TurnInput): string | null {
  if (!record.needsRetry || record.retryPrompt === null) return null;
  if (input.kind === 'retry' || input.kind === 'edit' || input.kind === 'restore') return null;
  return unheardEdit(record.retryPrompt, record.config, record.publishedVersion);
}

/**
 * 書いた文から始めて、まだ書き出す前に失敗した送信を「再送」せずに文を送ると、送った画像のことが Claude に届かず、
 * かざす画像は頼み直すこともできない（start-from-idea.md の R10）。その送信の内容（始める文も含む）を前に付ける
 */
function lostMaking(record: ProjectRecord, input: TurnInput): string | null {
  const unsent = record.needsRetry && input.kind === 'text';
  return unsent && record.config === null && fromIdea(record) ? record.retryPrompt : null;
}

function failTurn(record: ProjectRecord, text: string): ProjectRecord {
  record.timeline.push({ kind: 'error', text });
  record.needsRetry = true;
  return record;
}

/**
 * ユーザーの入力を 1 つ受け取り、Claude Code が質問を出すか返答を終えるまで会話を進める。
 * 渡したプロジェクトは変えず、進めた後のプロジェクトを返す（保存は呼び出し側）
 */
export async function runClaudeCodeTurn(
  original: ProjectRecord,
  input: TurnInput,
  deps: ClaudeCodeDeps,
): Promise<ProjectRecord> {
  const record = structuredClone(original);
  record.finishing = isFinishing(original, input);
  const sent = promptFor(record, input);
  // 編集の知らせの吹き出しも数えるので、promptFor の後で見る
  const missed =
    lostMaking(record, input) ??
    missedStart(record, input, heardStart(record))?.join('\n\n') ??
    lostEdit(record, input);
  const prompt = missed === null ? sent : `${missed}\n\n${sent}`;
  record.retryPrompt = prompt;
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

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, deps.turnTimeoutMs ?? TURN_TIMEOUT_MS);
  let asked = false;
  // 残りを任された返答で質問を断り、その後まだ文が無い
  let declined = false;
  // 書き出しの失敗を理由に質問を断った
  let askedOnFailure = false;
  // 最後に失敗した書き出しの後に、まだ文が無い
  let unexplained = false;
  // 最後の書き出しが誤りで失敗したまま
  let configFailed = false;
  let configErrors = 0;
  // いまの返答（replyId）の始まりの設定
  let configBefore = record.config;
  // いまの返答の最後の書き出しが失敗したまま（configFailed は前の返答の失敗も含む）
  let unreadFailure = false;
  let replyId: string | null = null;

  const askUser = deps.sdk.tool(
    ASK_USER,
    TOOLS[0]?.description as string,
    QuestionInput.shape,
    async (args) => {
      if (asked) return error(ONE_QUESTION);
      const parsed = parseQuestion(randomUUID(), args);
      const barred = record.finishing ? refuseQuestion(record, parsed) : null;
      if (barred !== null) {
        declined = true;
        return error(barred);
      }
      const unread = readFirst(configBefore, record.config, unreadFailure);
      if (unread !== null) {
        if (unreadFailure) askedOnFailure = true;
        return error(unread);
      }
      if (parsed === null) return error(BAD_QUESTION);
      const mismatch = refuseSeason(parsed, record.config);
      if (mismatch !== null) return error(mismatch);
      // 並べ方の断りは質問の文の終わりで見分けるので、最後に足す（layoutMove.ts）
      const question = tellLayoutMove(tellSeason(parsed, record.config), record.config);
      asked = true;
      declined = false;
      record.pendingQuestion = question;
      record.pendingToolUseId = question.id;
      record.timeline.push({ kind: 'question', question, answer: null });
      return ok(ASKED);
    },
  );

  const configError = (text: string): ToolResult => {
    configErrors += 1;
    unexplained = true;
    // 直せないまま続けても利用量が増えるだけなので、上限を超えたらこの返答ごと打ち切る
    if (configErrors > MAX_CONFIG_ERRORS) controller.abort();
    return error(text);
  };
  const configTool = (name: ConfigTool) => async (args: unknown) => {
    const outcome = await setConfig(record, name, args, deps.publish);
    configFailed = !outcome.ok;
    unreadFailure = !outcome.ok;
    return outcome.ok ? ok(outcome.text) : configError(outcome.text);
  };
  // SDK は形の合わない入力をここへ渡さずに英語の誤りで断るので、色で描く背景の写しだけは受け取り、
  // setConfig から、いまの背景を使うように返す（scene-background.md の R4）
  const { background } = Ar360ConfigSchema.shape;
  const painted = z.object({ type: z.literal('procedural') }).passthrough();
  const arShape = {
    ...Ar360ConfigSchema.shape,
    background: record.versions.some((v) => v.sceneReplaced === true)
      ? z.union([background, painted.describe('使えません')])
      : background,
  };
  const setArConfig = deps.sdk.tool(
    SET_AR_CONFIG,
    TOOLS[1]?.description as string,
    arShape,
    configTool(SET_AR_CONFIG),
  );
  const setImageTrackingConfig = deps.sdk.tool(
    SET_IMAGE_TRACKING_CONFIG,
    TOOLS[2]?.description as string,
    ImageTrackingInput.shape,
    configTool(SET_IMAGE_TRACKING_CONFIG),
  );

  // 書き出しのツールを呼んだ。形の合わない入力は SDK が断ってツールの処理に届かないので、返答の中身で見る
  let tried = false;
  let crashed = false;
  let authFailed = false;
  let failed = false;
  let refused = false;
  let wrote = false;
  let hidden = false;
  // 返答（API の呼び出し）ごとの使用量。result の累計は会話の引き継ぎや打ち切りで当てにならないので、
  // 受け取った返答を 1 回ずつ数える
  const calls = new Map<string, Usage>();
  try {
    const messages = deps.sdk.query({
      prompt,
      options: {
        model: MODEL,
        systemPrompt: CLAUDE_CODE_PROMPT,
        thinking: { type: 'adaptive' },
        effort: 'medium',
        maxTurns: MAX_CALLS_PER_TURN,
        // 組み込みの道具（ファイル・コマンド・Web）は使わせず、質問と設定の書き出しだけにする
        tools: [],
        allowedTools: Object.values(CLAUDE_CODE_TOOLS),
        permissionMode: 'dontAsk',
        // このリポジトリの CLAUDE.md・設定・スキルを読み込ませない
        settingSources: [],
        mcpServers: {
          [SERVER]: deps.sdk.createSdkMcpServer({
            name: SERVER,
            tools: [askUser, setArConfig, setImageTrackingConfig],
          }),
        },
        hooks: {
          // 質問を出したら返答をそこで終え、ユーザーの回答を待つ
          PostToolUse: [
            {
              matcher: CLAUDE_CODE_TOOLS.askUser,
              hooks: [async () => (asked ? { continue: false } : {})],
            },
          ],
        },
        persistSession: true,
        resume: record.sessionId ?? undefined,
        cwd: deps.workDir,
        // ログインしているアカウントで動かす（.env.local の API キーを Claude Code に使わせない）
        env: { ...(deps.env ?? process.env), ANTHROPIC_API_KEY: undefined },
        abortController: controller,
      },
    });
    for await (const message of messages) {
      if ('session_id' in message && typeof message.session_id === 'string') {
        record.sessionId = message.session_id;
      }
      // 断られた知らせは、別のメッセージ・エラーの返答・ふつうの返答のどの形でも届く
      if (message.type === 'system' && message.subtype === 'model_refusal_no_fallback') {
        refused = true;
      }
      if (message.type === 'assistant') {
        if (message.message.stop_reason === 'refusal') refused = true;
        if (message.error !== undefined) {
          if (AUTH_ERRORS.has(message.error)) authFailed = true;
          else failed = true;
          // エラーの返答の文は SDK が作る英語の説明（例 "Failed to authenticate. API Error: 401"）で、
          // Claude の発言ではない。原因はログに残し、画面には定型の案内だけを出す
          console.error(message.message.content);
          continue;
        }
        // 1 回の返答はブロックごとのメッセージに分かれて届き、どれにも同じ返答の usage が付く
        const { id, usage } = message.message;
        // 次の返答に進んだら、前の返答の書き出しの結果は読み終えている
        if (id !== replyId) {
          configBefore = record.config;
          unreadFailure = false;
        }
        replyId = id;
        calls.set(id, maxUsage(calls.get(id) ?? EMPTY_USAGE, usageFromApi(usage)));
        if (
          message.message.content.some((b) => b.type === 'tool_use' && CONFIG_TOOLS.has(b.name))
        ) {
          tried = true;
        }
        const { said, hidden: hid, shown } = assistantText(message.message.content);
        if (shown.length > 0) record.timeline.push({ kind: 'assistant', text: shown });
        if (said) wrote = true;
        // 英語だけで隠した文は、画面には出ていない
        if (shown.length > 0) {
          declined = false;
          // 失敗と同じ返答の文は、書き出しの結果を読む前に書いたもの
          if (!unreadFailure) unexplained = false;
        }
        if (hid) hidden = true;
      }
      if (message.type === 'result' && message.subtype !== 'success') failed = true;
    }
  } catch (cause) {
    console.error(cause);
    crashed = true;
  } finally {
    clearTimeout(timer);
    // 失敗・打ち切りで返る場合も、受け取った返答の分は料金がかかっているので足す
    for (const usage of calls.values()) record.usage = addUsage(record.usage, usage);
  }
  // 断られた後、SDK は例外で終わることがある。同じ依頼はまた断られるので、ログインの案内や再送は出さない
  if (refused) {
    record.timeline.push({ kind: 'error', text: MESSAGES.refusal });
    return record;
  }
  // 質問は届いているので、その後に何で終わっても答えてもらう（chat-question-after-failure.md）
  if (asked) return succeed();
  // 打ち切った後に SDK が例外を投げずに終わっても、途中までの文で成功にしない
  if (configErrors > MAX_CONFIG_ERRORS) return failTurn(record, MESSAGES.config);
  if (timedOut) return failTurn(record, MESSAGES.failed);
  // 時間切れ以外で例外になるのは、Claude Code を起動できない・ログインしていないとき
  if (crashed || authFailed) return failTurn(record, CLAUDE_CODE_MESSAGES.credentials);
  if (failed) return failTurn(record, MESSAGES.failed);
  // 質問を断った回は、断る前の文を仕上がりの説明とは数えない。形の合わない書き出しは SDK が断り、ここには
  // 誤りが届かないので、何も書き出せていなければ失敗にする（再送は、答えと指示を丸ごと送り直す）
  const published = record.publishedVersion > publishedBefore;
  // 書いた文から作りきる返答では、書き出せていないのに「作りました」という文で終わっても失敗にする
  const unmade = record.finishing === true && record.config === null && (tried || configFailed);
  const unfixed = unmade || (configFailed && (declined || (askedOnFailure && unexplained)));
  if (!unfixed && (published || (wrote && !declined))) return succeed();
  // 文も質問も書き出しも無いまま終わった
  return failTurn(record, MESSAGES.failed);
}
