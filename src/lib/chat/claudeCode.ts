import { randomUUID } from 'node:crypto';
import type * as ClaudeAgentSdk from '@anthropic-ai/claude-agent-sdk';
import { type Ar360Config, Ar360ConfigSchema, parseAr360Config } from '../ar360/config';
import type { ProjectRecord } from '../projects/store';
import type { Question, Usage } from '../projects/types';
import { addUsage, EMPTY_USAGE, maxUsage, usageFromApi } from '../projects/usage';
import { formatAnswer } from './a2ui';
import {
  imageError,
  imageQuestionFor,
  MAX_CALLS_PER_TURN,
  MAX_TOOL_ERRORS,
  MESSAGES,
  MODEL,
  TOOL_SKIPPED,
  TURN_TIMEOUT_MS,
  type TurnInput,
  TurnInputError,
  uploadAnswer,
  uploadBubble,
  uploadMessage,
  uploadNotice,
  withdrawQuestion,
} from './agent';
import { editBubble, editMessage } from './edit';
import { repairMojibake } from './mojibake';
import { START_MESSAGE, SYSTEM_PROMPT } from './prompt';
import { lenientShape } from './sdkShape';
import {
  ASK_USER,
  parseQuestion,
  QUESTION_ERRORS,
  QuestionInput,
  SET_AR_CONFIG,
  TOOLS,
} from './tools';

/**
 * 手元にインストールした Claude Code（ログイン中のアカウント）を通して会話を進める経路。
 * 開発者本人のローカル開発専用（claude.ai のログインを他人向けの製品で使わせることは認められていない）
 */
export type ClaudeCodeSdk = Pick<typeof ClaudeAgentSdk, 'query' | 'tool' | 'createSdkMcpServer'>;

export type ClaudeCodeDeps = {
  sdk: ClaudeCodeSdk;
  publish: (config: Ar360Config) => Promise<void>;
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
} as const;

export const CLAUDE_CODE_PROMPT = `${SYSTEM_PROMPT}

## この環境の道具
- ask_user と set_ar_config 以外の道具（ファイルの読み書き・コマンドの実行・Web の取得など）は使えません
- ask_user を呼んだら、その返答はそこで終わります。ユーザーの回答は次のメッセージで届きます。1 回の返答で ask_user は 1 回だけ、最後に呼んでください`;

export const CLAUDE_CODE_MESSAGES = {
  credentials:
    'Claude Code を使えませんでした。ターミナルで `claude` を実行してログインしてから、再送してください',
} as const;

const ASKED = '質問を画面に出しました。ユーザーの回答は次のメッセージで届きます。';
const AUTH_ERRORS = new Set(['authentication_failed', 'oauth_org_not_allowed']);

type ToolResult = { content: { type: 'text'; text: string }[]; isError?: boolean };
const ok = (text: string): ToolResult => ({ content: [{ type: 'text', text }] });
const error = (text: string): ToolResult => ({ content: [{ type: 'text', text }], isError: true });

function answerPrompt(question: Question, answer: string): string {
  return `質問「${question.text}」への回答: ${answer}`;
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
      return START_MESSAGE;
    case 'text': {
      const text = input.text.trim();
      if (text.length === 0) throw new TurnInputError('メッセージが空です');
      record.timeline.push({ kind: 'user', text });
      const question = closeQuestion(record, text);
      return question === null ? text : answerPrompt(question, text);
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
      closeQuestion(record, answer);
      return answerPrompt(question, answer);
    }
    case 'upload': {
      const { image, questionId } = input;
      if (questionId !== null) {
        const question = imageQuestionFor(record, questionId);
        const bubble = uploadBubble(image);
        record.timeline.push({ kind: 'user', text: bubble });
        closeQuestion(record, bubble);
        return answerPrompt(question, uploadAnswer(image));
      }
      record.timeline.push({ kind: 'notice', text: uploadNotice(image) });
      return `${skipNote(record)}${uploadMessage(image)}`;
    }
    case 'edit':
      record.timeline.push({ kind: 'user', text: editBubble(input.target) });
      return `${skipNote(record)}${editMessage(input.target, input.before, input.config, input.version)}`;
    case 'retry':
      if (!record.needsRetry || record.retryPrompt === null) {
        throw new TurnInputError('やり直す返答はありません');
      }
      return record.retryPrompt;
  }
}

/** 取り下げた質問を Claude に伝える前置き。Claude Code の会話には「質問を画面に出した」と残っているため */
export const WITHDRAWN_NOTE = (text: string) =>
  `（直前に出した質問「${text}」は、誤りが上限に達したため画面に出さずに取り下げました。ユーザーはこの質問を見ていません）\n`;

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
  const body = promptFor(record, input);
  // 取り下げた質問の知らせは、Claude Code に届くまで記録に残し、届かずに失敗したら次の送信（再送・発言など）で伝える。
  // 再送で送り直す文には含めない（届いた知らせを二度送らない）
  const prompt =
    record.withdrawnQuestion === null ? body : `${WITHDRAWN_NOTE(record.withdrawnQuestion)}${body}`;
  record.retryPrompt = body;
  await deps.checkpoint?.({ ...record, needsRetry: true });
  record.needsRetry = false;
  const publishedBefore = record.publishedVersion;

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, deps.turnTimeoutMs ?? TURN_TIMEOUT_MS);
  let asked = false;
  // set_ar_config と ask_user の形の誤りを合わせて数える。上限を超えたら、そのときの文言で打ち切る
  let toolErrors = 0;
  let gaveUp: string | null = null;
  const countError = (text: string, giveUpWith: string): ToolResult => {
    toolErrors += 1;
    // 直せないまま続けても利用量が増えるだけなので、上限を超えたらこの返答ごと打ち切る
    if (toolErrors > MAX_TOOL_ERRORS) {
      gaveUp = giveUpWith;
      if (asked) {
        // asked なら、この返答で出した質問が保留中になっている
        record.withdrawnQuestion = (record.pendingQuestion as Question).text;
        withdrawQuestion(record);
      }
      controller.abort();
    }
    return error(text);
  };

  const askUser = deps.sdk.tool(
    ASK_USER,
    TOOLS[0]?.description as string,
    // SDK の検証では弾かず、文字化けだけ戻してハンドラに渡す（検証は API の経路と同じ parseQuestion）
    lenientShape(QuestionInput.shape),
    async (args) => {
      if (gaveUp !== null) return error(TOOL_SKIPPED);
      if (asked) return error(QUESTION_ERRORS.oneQuestion);
      const question = parseQuestion(randomUUID(), args);
      if (question === null) return countError(QUESTION_ERRORS.badQuestion, MESSAGES.question);
      asked = true;
      record.pendingQuestion = question;
      record.pendingToolUseId = question.id;
      record.timeline.push({ kind: 'question', question, answer: null });
      return ok(ASKED);
    },
  );

  const configError = (text: string): ToolResult => countError(text, MESSAGES.config);
  const setArConfig = deps.sdk.tool(
    SET_AR_CONFIG,
    TOOLS[1]?.description as string,
    lenientShape(Ar360ConfigSchema.shape),
    async (args) => {
      if (gaveUp !== null) return error(TOOL_SKIPPED);
      const parsed = parseAr360Config(args);
      if (!parsed.ok) return configError(`設定に誤りがあります:\n${parsed.errors.join('\n')}`);
      const config = parsed.config;
      const missing = imageError(config, record.uploads);
      if (missing !== null) return configError(missing);
      try {
        await deps.publish(config);
      } catch (cause) {
        console.error(cause);
        return configError(
          `書き出せませんでした: ${cause instanceof Error ? cause.message : String(cause)}`,
        );
      }
      record.config = config;
      record.title = config.title;
      record.publishedVersion += 1;
      return ok(
        `書き出しました（バージョン ${record.publishedVersion}）。ユーザーの画面のプレビューが更新されました。`,
      );
    },
  );

  let authFailed = false;
  let failed = false;
  let refused = false;
  let wrote = false;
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
        allowedTools: [CLAUDE_CODE_TOOLS.askUser, CLAUDE_CODE_TOOLS.setArConfig],
        permissionMode: 'dontAsk',
        // このリポジトリの CLAUDE.md・設定・スキルを読み込ませない
        settingSources: [],
        mcpServers: {
          [SERVER]: deps.sdk.createSdkMcpServer({ name: SERVER, tools: [askUser, setArConfig] }),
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
    let delivered = false;
    for await (const message of messages) {
      if ('session_id' in message && typeof message.session_id === 'string') {
        record.sessionId = message.session_id;
      }
      if (message.type === 'assistant') {
        if (message.error !== undefined) {
          if (AUTH_ERRORS.has(message.error)) authFailed = true;
          else failed = true;
          // エラーの返答の文は SDK が作る英語の説明（例 "Failed to authenticate. API Error: 401"）で、
          // Claude の発言ではない。原因はログに残し、画面には定型の案内だけを出す
          console.error(message.message.content);
          continue;
        }
        // Claude の返答が届いたら、送った文（取り下げた質問の知らせを含む）は Claude が読んでいる。
        // 会話の始まり（system）やエラーの返答だけでは、文が会話に入ったか分からないので消さない
        if (!delivered) {
          delivered = true;
          record.withdrawnQuestion = null;
        }
        // 1 回の返答はブロックごとのメッセージに分かれて届き、どれにも同じ返答の usage が付く
        const { id, usage } = message.message;
        calls.set(id, maxUsage(calls.get(id) ?? EMPTY_USAGE, usageFromApi(usage)));
        const text = message.message.content
          .flatMap((b) => (b.type === 'text' ? [repairMojibake(b.text).trim()] : []))
          .filter((t) => t.length > 0)
          .join('\n');
        if (text.length > 0) {
          record.timeline.push({ kind: 'assistant', text });
          wrote = true;
        }
        if (message.message.stop_reason === 'refusal') refused = true;
      }
      if (message.type === 'result' && message.subtype !== 'success') failed = true;
    }
  } catch (cause) {
    console.error(cause);
    if (gaveUp !== null) return failTurn(record, gaveUp);
    if (timedOut) return failTurn(record, MESSAGES.failed);
    // 時間切れ以外で投げられるのは、Claude Code を起動できない・ログインしていないとき
    return failTurn(record, CLAUDE_CODE_MESSAGES.credentials);
  } finally {
    clearTimeout(timer);
    // 失敗・打ち切りで返る場合も、受け取った返答の分は料金がかかっているので足す
    for (const usage of calls.values()) record.usage = addUsage(record.usage, usage);
  }
  // 打ち切った後に SDK が例外を投げずに終わっても、途中までの文で成功にしない
  if (gaveUp !== null) return failTurn(record, gaveUp);
  if (timedOut) return failTurn(record, MESSAGES.failed);
  if (authFailed) return failTurn(record, CLAUDE_CODE_MESSAGES.credentials);
  if (refused) {
    record.timeline.push({ kind: 'error', text: MESSAGES.refusal });
    return record;
  }
  if (asked) return record;
  if (failed) return failTurn(record, MESSAGES.failed);
  // 文も質問も書き出しも無いまま終わった
  if (!wrote && record.publishedVersion === publishedBefore) {
    return failTurn(record, MESSAGES.failed);
  }
  return record;
}
