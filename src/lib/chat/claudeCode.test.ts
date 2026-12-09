// @vitest-environment node
import * as ClaudeAgentSdk from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it, vi } from 'vitest';
import { connectSdkMcpServer } from '../../../test/sdkMcpClient';
import { expectSameDescriptions } from '../../../test/toolDescriptions';
import type { Ar360Config } from '../ar360/config';
import type { ProjectRecord } from '../projects/store';
import type { Question } from '../projects/types';
import { EMPTY_USAGE } from '../projects/usage';
import {
  MAX_CALLS_PER_TURN,
  MESSAGES,
  MODEL,
  TOOL_SKIPPED,
  type TurnInput,
  TurnInputError,
  uploadMessage,
} from './agent';
import {
  CLAUDE_CODE_MESSAGES,
  CLAUDE_CODE_PROMPT,
  CLAUDE_CODE_TOOLS,
  type ClaudeCodeDeps,
  type ClaudeCodeSdk,
  runClaudeCodeTurn,
  WITHDRAWN_NOTE,
} from './claudeCode';
import { editMessage } from './edit';
import { START_MESSAGE, SYSTEM_PROMPT } from './prompt';
import { TOOLS } from './tools';

const config: Ar360Config = {
  title: '夜の森',
  description: '',
  background: { type: 'image', file: 'image-1.jpg' },
  objects: [{ shape: 'box', color: '#FFFFFF', label: '' }],
  layout: { type: 'ring', distance: 5 },
  lp: {
    align: 'center',
    verticalPosition: 'center',
    background: { type: 'solid', color: '#FBF7EF' },
    textColor: '#14213D',
    buttonColor: '#F2A541',
    buttonTextColor: '#14213D',
    font: 'gothic',
    buttonRadius: 'rounded',
    blocks: [
      { type: 'heading', text: 'LP の見出し', size: 'large' },
      { type: 'text', text: 'LP の本文' },
      { type: 'howTo' },
      { type: 'button', text: '始める' },
    ],
  },
  ui: {
    compass: 'top',
    viewToggle: 'bottom',
    sound: 'none',
    recenter: 'bottom',
    counter: 'top',
    reticle: true,
  },
  features: { findGame: true, spatialAudio: false, fireworks: false, walking: false },
};

const question: Question = {
  id: 'q1',
  text: '時間帯は？',
  options: [{ label: '夜', value: 'night' }],
  multiple: false,
  allowText: true,
  image: false,
};

function project(overrides: Partial<ProjectRecord> = {}): ProjectRecord {
  return {
    id: '00000000-0000-4000-8000-000000000000',
    createdAt: '2026-12-04T00:00:00.000Z',
    updatedAt: '2026-12-04T00:00:00.000Z',
    title: null,
    config: null,
    publishedVersion: 0,
    pendingQuestion: null,
    pendingToolUseId: null,
    pendingToolResults: [],
    history: [],
    timeline: [],
    needsRetry: false,
    // 設定の例が指す画像は、アップロード済みにしておく
    uploads: [{ file: 'image-1.jpg', width: 4096, height: 2048, bytes: 1 }],
    backend: 'claude-code',
    usage: EMPTY_USAGE,
    sessionId: null,
    retryPrompt: null,
    sendStart: null,
    withdrawnQuestion: null,
    ...overrides,
  };
}

const asked = project({
  sessionId: 's1',
  pendingQuestion: question,
  pendingToolUseId: 'q1',
  timeline: [{ kind: 'question', question, answer: null }],
});

type Options = Record<string, unknown> & {
  mcpServers: { ar: ReturnType<typeof ClaudeAgentSdk.createSdkMcpServer> };
  hooks: {
    PostToolUse: {
      matcher: string;
      hooks: ((input: unknown, id: string, o: object) => Promise<object>)[];
    }[];
  };
  abortController: AbortController;
};
type Context = {
  prompt: string;
  options: Options;
  /** Claude がツールを呼んだときと同じように、ツールを実行して PostToolUse のフックを通す */
  callTool: (
    name: string,
    input: unknown,
  ) => Promise<{ text: string; isError: boolean; stop: boolean }>;
  /** Claude Code が Claude に見せる道具の一覧（MCP の tools/list） */
  listTools: () => ReturnType<Awaited<ReturnType<typeof connectSdkMcpServer>>['listTools']>;
};

/** UTF-8 のバイト列を Windows-1252 として読んだ形（仕様 R23 の文字化け）を作る */
const garble = (t: string) => new TextDecoder('windows-1252').decode(new TextEncoder().encode(t));
const init = { type: 'system', subtype: 'init', session_id: 's1' };
const text = (value: string) => ({
  type: 'assistant',
  session_id: 's1',
  message: {
    id: 'msg',
    usage: { input_tokens: 0, output_tokens: 0 },
    content: [{ type: 'text', text: value }],
  },
});
const success = {
  type: 'result',
  modelUsage: {},
  subtype: 'success',
  session_id: 's1',
  is_error: false,
};

/**
 * Agent SDK の代わり。query だけを偽物にし、ツールと MCP サーバーは本物の SDK で作る。
 * callTool は Claude Code と同じく MCP サーバーにツールの呼び出しを送るので、SDK が shape で
 * 弾いた入力はハンドラを呼ばずに isError で返る（本物と同じ）
 */
function fakeSdk(script: (ctx: Context) => AsyncGenerator<unknown>) {
  const calls: { prompt: string; options: Options }[] = [];
  const sdk = {
    tool: ClaudeAgentSdk.tool,
    createSdkMcpServer: ClaudeAgentSdk.createSdkMcpServer,
    query: ({ prompt, options }: { prompt: string; options: Options }) => {
      calls.push({ prompt, options });
      const client = connectSdkMcpServer(options.mcpServers.ar);
      const callTool = async (name: string, input: unknown) => {
        const result = await (await client).callTool(name, input);
        let stop = false;
        for (const matcher of options.hooks.PostToolUse) {
          if (!new RegExp(`^${matcher.matcher}$`).test(`mcp__ar__${name}`)) continue;
          for (const hook of matcher.hooks) {
            const out = (await hook({ tool_name: `mcp__ar__${name}` }, 'tu', {})) as {
              continue?: boolean;
            };
            if (out.continue === false) stop = true;
          }
        }
        return {
          text: result.content.map((c) => c.text).join(''),
          isError: result.isError === true,
          stop,
        };
      };
      return script({
        prompt,
        options,
        callTool,
        listTools: async () => (await client).listTools(),
      });
    },
  } as unknown as ClaudeCodeSdk;
  return { sdk, calls };
}

function deps(sdk: ClaudeCodeSdk, overrides: Partial<ClaudeCodeDeps> = {}): ClaudeCodeDeps {
  return { sdk, publish: vi.fn(async () => {}), workDir: '/work', env: {}, ...overrides };
}

async function* reply(...messages: unknown[]) {
  for (const m of messages) yield m;
}

const apiUsage = (input: number, cacheRead: number, cacheWrite: number, output: number) => ({
  input_tokens: input,
  output_tokens: output,
  cache_read_input_tokens: cacheRead,
  cache_creation_input_tokens: cacheWrite,
  cache_creation: { ephemeral_5m_input_tokens: cacheWrite, ephemeral_1h_input_tokens: 0 },
});
/** 1 回の返答（id）のうちの 1 ブロック。SDK はブロックごとにメッセージを分け、どれにも同じ返答の usage を付ける */
const block = (id: string, usage: ReturnType<typeof apiUsage>, content: unknown[] = []) => ({
  type: 'assistant',
  session_id: 's1',
  message: { id, usage, content },
});
const tokens = (input: number, cacheRead: number, cacheWrite: number, output: number) => ({
  inputTokens: input,
  cacheReadTokens: cacheRead,
  cacheWriteTokens: cacheWrite,
  cacheWrite1hTokens: 0,
  outputTokens: output,
});

describe('使用量', () => {
  it('受け取った返答ごとに usage を 1 回ずつ足す（同じ返答のブロックは二重に数えない）', async () => {
    const { sdk } = fakeSdk(() =>
      reply(
        init,
        block('m1', apiUsage(100, 2000, 300, 10), [{ type: 'thinking', thinking: '…' }]),
        block('m1', apiUsage(100, 2000, 300, 50), [{ type: 'text', text: 'はい' }]),
        block('m2', apiUsage(7, 8, 9, 10), [{ type: 'text', text: 'どうぞ' }]),
        success,
      ),
    );
    const before = project({ sessionId: 's1', usage: tokens(1, 1, 1, 1) });
    const result = await runClaudeCodeTurn(before, { kind: 'text', text: '森' }, deps(sdk));
    expect(result.usage).toEqual(tokens(108, 2009, 310, 61));
    expect(before.usage).toEqual(tokens(1, 1, 1, 1));
  });

  it('1 時間のキャッシュの書き込みも分けて足す', async () => {
    const { sdk } = fakeSdk(() =>
      reply(
        block(
          'm1',
          {
            ...apiUsage(1, 0, 10, 1),
            cache_creation: { ephemeral_5m_input_tokens: 4, ephemeral_1h_input_tokens: 6 },
          },
          [{ type: 'text', text: 'はい' }],
        ),
        success,
      ),
    );
    const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
    expect(result.usage).toEqual({ ...tokens(1, 0, 10, 1), cacheWrite1hTokens: 6 });
  });

  it('result が来ない打ち切り（設定の誤りの上限・時間切れ）や例外でも、受け取った返答の分は足す', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { sdk } = fakeSdk(async function* () {
      yield block('m1', apiUsage(3, 0, 0, 4), [{ type: 'text', text: '作ります' }]);
      throw new Error('aborted');
    });
    const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
    expect(result.needsRetry).toBe(true);
    expect(result.usage).toEqual(tokens(3, 0, 0, 4));

    const quiet = fakeSdk(() => reply(block('m1', apiUsage(5, 0, 0, 6))));
    const ended = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(quiet.sdk));
    expect(ended.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.failed });
    expect(ended.usage).toEqual(tokens(5, 0, 0, 6));
  });

  it('エラーの返答（SDK が作るもの）と result の累計は足さない', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { sdk } = fakeSdk(() =>
      reply(
        { ...block('m1', apiUsage(9, 9, 9, 9)), error: 'server_error' },
        {
          ...success,
          modelUsage: {
            'claude-opus-5-5': {
              inputTokens: 500,
              outputTokens: 500,
              cacheReadInputTokens: 500,
              cacheCreationInputTokens: 500,
            },
          },
        },
      ),
    );
    const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
    expect(result.usage).toEqual(EMPTY_USAGE);
  });
});

describe('runClaudeCodeTurn', () => {
  it('会話を始め、組み込みの道具と設定ファイルを使わせずに Claude Code を呼ぶ', async () => {
    const { sdk, calls } = fakeSdk(() => reply(init, text('はじめまして'), text(' '), success));
    const original = project();
    const env = { PATH: '/bin', HOME: '/home/a', ANTHROPIC_API_KEY: 'from-env-local' };
    const result = await runClaudeCodeTurn(original, { kind: 'start' }, deps(sdk, { env }));

    expect(calls).toHaveLength(1);
    const { prompt, options } = calls[0] as { prompt: string; options: Options };
    expect(prompt).toBe(START_MESSAGE);
    expect(options).toMatchObject({
      model: MODEL,
      systemPrompt: CLAUDE_CODE_PROMPT,
      thinking: { type: 'adaptive' },
      effort: 'medium',
      maxTurns: MAX_CALLS_PER_TURN,
      tools: [],
      allowedTools: [CLAUDE_CODE_TOOLS.askUser, CLAUDE_CODE_TOOLS.setArConfig],
      permissionMode: 'dontAsk',
      settingSources: [],
      persistSession: true,
      cwd: '/work',
      // ログインしているアカウントで動かす（.env.local の API キーを Claude Code に渡さない）
      env: { PATH: '/bin', HOME: '/home/a', ANTHROPIC_API_KEY: undefined },
    });
    expect(options.resume).toBeUndefined();
    expect(options.abortController).toBeInstanceOf(AbortController);
    expect(options.mcpServers.ar).toMatchObject({ type: 'sdk', name: 'ar' });
    expect(options.hooks.PostToolUse).toEqual([
      { matcher: CLAUDE_CODE_TOOLS.askUser, hooks: [expect.any(Function)] },
    ]);

    expect(result.timeline).toEqual([{ kind: 'assistant', text: 'はじめまして' }]);
    expect(result.sessionId).toBe('s1');
    expect(result.retryPrompt).toBe(START_MESSAGE);
    expect(result.needsRetry).toBe(false);
    expect(original.sessionId).toBeNull();
  });

  it('道具の名前・説明・プロンプト', () => {
    expect(CLAUDE_CODE_TOOLS).toEqual({
      askUser: 'mcp__ar__ask_user',
      setArConfig: 'mcp__ar__set_ar_config',
    });
    expect(CLAUDE_CODE_PROMPT.startsWith(SYSTEM_PROMPT)).toBe(true);
    expect(CLAUDE_CODE_PROMPT).toContain(
      'ask_user を呼んだら、その返答はそこで終わります。ユーザーの回答は次のメッセージで届きます。',
    );
    expect(CLAUDE_CODE_MESSAGES.credentials).toBe(
      'Claude Code を使えませんでした。ターミナルで `claude` を実行してログインしてから、再送してください',
    );
  });

  it('質問を出したら、その返答で止めて質問を待つ', async () => {
    const results: { text: string; isError: boolean; stop: boolean }[] = [];
    const { sdk } = fakeSdk(async function* ({ callTool }) {
      yield init;
      yield text('聞かせてください');
      results.push(await callTool('ask_user', { ...question, id: undefined }));
      results.push(await callTool('ask_user', { ...question, text: '2 つ目' }));
      yield success;
    });
    const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
    expect(results[0]).toEqual({
      text: '質問を画面に出しました。ユーザーの回答は次のメッセージで届きます。',
      isError: false,
      stop: true,
    });
    expect(results[1]).toEqual({
      text: '1 回の返答で出せる質問は 1 つだけです。',
      isError: true,
      stop: true,
    });
    const pending = result.pendingQuestion as Question;
    expect(pending).toEqual({ ...question, id: pending.id });
    expect(pending.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(result.pendingToolUseId).toBe(pending.id);
    expect(result.timeline).toEqual([
      { kind: 'assistant', text: '聞かせてください' },
      { kind: 'question', question: pending, answer: null },
    ]);
  });

  it('形の崩れた質問はエラーで返し、止めない', async () => {
    const results: { text: string; isError: boolean; stop: boolean }[] = [];
    const { sdk } = fakeSdk(async function* ({ callTool }) {
      results.push(await callTool('ask_user', { text: '' }));
      yield success;
    });
    const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
    expect(results[0]).toEqual({
      text: '質問の形が正しくありません。text（1〜200 文字）・options（選択肢の配列。8 個まで、自由記述だけなら []。label と value はそれぞれ 1〜40 文字）・multiple と allowText（true か false）は必須で、image は省略するか true か false にします。image が true でなければ、選択肢か自由記述のどちらかが必要です。',
      isError: true,
      stop: false,
    });
    expect(result.pendingQuestion).toBeNull();
  });

  it('Claude に見せる道具は ask_user と set_ar_config で、道具と項目ごとの説明は API の経路と同じ、引数の定義は型・enum・必須・上限を持つ', async () => {
    let tools: Awaited<ReturnType<Context['listTools']>> = [];
    const { sdk } = fakeSdk(async function* ({ listTools }) {
      tools = await listTools();
      yield success;
    });
    await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
    expect(tools.map((t) => [t.name, t.description])).toEqual([
      ['ask_user', TOOLS[0]?.description],
      ['set_ar_config', TOOLS[1]?.description],
    ]);
    expect(tools[0]?.inputSchema).toMatchObject({
      required: ['text', 'options', 'multiple', 'allowText'],
      properties: { text: { type: 'string', maxLength: 200 }, options: { maxItems: 8 } },
    });
    expect(tools[1]?.inputSchema).toMatchObject({
      required: ['title', 'description', 'background', 'objects', 'layout', 'features', 'lp', 'ui'],
      properties: {
        title: { type: 'string', maxLength: 40 },
        layout: { anyOf: expect.arrayContaining([expect.objectContaining({ type: 'object' })]) },
      },
    });
    // 項目ごとの説明も、実際に登録した道具で API の経路と同じ（仕様の決定 108〜110）
    expectSameDescriptions(tools[0]?.inputSchema, TOOLS[0]?.input_schema);
    expectSameDescriptions(tools[1]?.inputSchema, TOOLS[1]?.input_schema);
  });

  it('上限・範囲・型の誤りも SDK で弾かず、API の経路と同じ日本語の文言で返す', async () => {
    const inputs: ['set_ar_config' | 'ask_user', unknown][] = [
      [
        'set_ar_config',
        { ...config, title: 'あ'.repeat(41), objects: 'x', layout: { type: 'ring', distance: 25 } },
      ],
      ['ask_user', { ...question, text: 'あ'.repeat(201) }],
      [
        'ask_user',
        {
          ...question,
          options: Array.from({ length: 9 }, (_, i) => ({ label: `l${i}`, value: `v${i}` })),
        },
      ],
      ['ask_user', { ...question, multiple: 'yes' }],
      ['ask_user', { ...question, options: [{ label: 'あ'.repeat(41), value: 'a' }] }],
      ['ask_user', { text: 'お名前は？', multiple: false, allowText: true }],
      ['ask_user', { ...question, image: 'yes' }],
    ];
    const results: { text: string; isError: boolean; stop: boolean }[] = [];
    const publish = vi.fn(async () => {});
    // 1 つずつ別の送信で確かめる（同じ送信で 5 回を超えると打ち切るため）
    for (const [name, input] of inputs) {
      const { sdk } = fakeSdk(async function* ({ callTool }) {
        results.push(await callTool(name, input));
        yield success;
      });
      const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk, { publish }));
      expect(result.pendingQuestion).toBeNull();
    }
    const badQuestion = {
      text: '質問の形が正しくありません。text（1〜200 文字）・options（選択肢の配列。8 個まで、自由記述だけなら []。label と value はそれぞれ 1〜40 文字）・multiple と allowText（true か false）は必須で、image は省略するか true か false にします。image が true でなければ、選択肢か自由記述のどちらかが必要です。',
      isError: true,
      stop: false,
    };
    expect(results).toEqual([
      {
        text: '設定に誤りがあります:\ntitle: 40 文字以下にしてください\nobjects: 配列にしてください\nlayout.distance: 20 以下にしてください',
        isError: true,
        stop: false,
      },
      badQuestion,
      badQuestion,
      badQuestion,
      badQuestion,
      badQuestion,
      badQuestion,
    ]);
    expect(publish).not.toHaveBeenCalled();
  });

  it('enum の誤りと中の未知の項目は API の経路と同じ日本語の文で返し、最上位の未知の項目は取り除いて書き出す', async () => {
    const results: { text: string; isError: boolean; stop: boolean }[] = [];
    const { sdk } = fakeSdk(async function* ({ callTool }) {
      results.push(
        await callTool('set_ar_config', {
          ...config,
          objects: [{ shape: 'pyramid', color: '#FFFFFF', label: '' }],
          layout: { type: 'ring', distance: 5, foo: 1 },
        }),
      );
      results.push(await callTool('set_ar_config', { ...config, topExtra: 1 }));
      yield success;
    });
    const publish = vi.fn(async () => {});
    const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk, { publish }));
    expect(results).toEqual([
      {
        text:
          '設定に誤りがあります:\nobjects.0.shape: torusKnot / icosahedron / octahedron / torus / dodecahedron / cone / box / sphere / tetrahedron のどれかにしてください\n' +
          'layout: 使えない項目があります: foo',
        isError: true,
        stop: false,
      },
      {
        text: '書き出しました（バージョン 1）。ユーザーの画面のプレビューが更新されました。',
        isError: false,
        stop: false,
      },
    ]);
    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledWith(config);
    expect(result.publishedVersion).toBe(1);
  });

  it('type の誤り・型の誤り・選択肢に文字列でない値も、SDK を通ったあと API の経路と同じ日本語の文で返す', async () => {
    const results: { text: string; isError: boolean; stop: boolean }[] = [];
    const { sdk } = fakeSdk(async function* ({ callTool }) {
      results.push(
        await callTool('set_ar_config', {
          ...config,
          title: 3,
          objects: [{ shape: null, color: '#FFFFFF', label: '', spin: 'yes' }],
          layout: { type: 'spiral', distance: 5 },
          features: { ...config.features, walking: 'yes' },
          ui: { ...config.ui, compass: 1 },
        }),
      );
      results.push(
        await callTool('set_ar_config', {
          ...config,
          layout: { distance: 5 },
          background: { type: 'image', file: 'image-1.jpg', extra: 1 },
          lp: { ...config.lp, blocks: 'x' },
        }),
      );
      yield success;
    });
    const publish = vi.fn(async () => {});
    await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk, { publish }));
    expect(results).toEqual([
      {
        text:
          '設定に誤りがあります:\ntitle: 文字列にしてください\n' +
          'objects.0.shape: torusKnot / icosahedron / octahedron / torus / dodecahedron / cone / box / sphere / tetrahedron のどれかにしてください\n' +
          'objects.0.spin: true か false にしてください\n' +
          'layout.type: ring / arc / front / scatter / manual のどれかにしてください\n' +
          'features.walking: true か false にしてください\n' +
          'ui.compass: none / top / bottom のどれかにしてください',
        isError: true,
        stop: false,
      },
      {
        text:
          '設定に誤りがあります:\nbackground: 使えない項目があります: extra\n' +
          'layout.type: ring / arc / front / scatter / manual のどれかにしてください\n' +
          'lp.blocks: 配列にしてください',
        isError: true,
        stop: false,
      },
    ]);
    expect(publish).not.toHaveBeenCalled();
  });

  it('文字化けを戻しても上限を超える設定は、戻した文字で誤りを返し、回数に数える', async () => {
    const aborted: boolean[] = [];
    const results: { text: string; isError: boolean; stop: boolean }[] = [];
    const { sdk } = fakeSdk(async function* ({ callTool, options }) {
      yield* reply();
      for (let i = 0; i < 5; i++) {
        results.push(
          await callTool('set_ar_config', { ...config, title: garble('森'.repeat(41)) }),
        );
        aborted.push(options.abortController.signal.aborted);
      }
      throw new Error('aborted');
    });
    const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
    expect(results[0]).toEqual({
      text: '設定に誤りがあります:\ntitle: 40 文字以下にしてください',
      isError: true,
      stop: false,
    });
    expect(aborted).toEqual([false, false, false, false, true]);
    expect(result.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.config });
  });

  it('ask_user の形の誤りも設定の誤りと合わせて数え、5 回目が質問なら質問の文言で打ち切る', async () => {
    const badConfig = { ...config, title: 'あ'.repeat(41) };
    const badQuestion = { ...question, text: 'あ'.repeat(201) };
    const run = async (inputs: ['set_ar_config' | 'ask_user', unknown][]) => {
      const aborted: boolean[] = [];
      const { sdk } = fakeSdk(async function* ({ callTool, options }) {
        yield* reply();
        for (const [name, input] of inputs) {
          await callTool(name, input);
          aborted.push(options.abortController.signal.aborted);
        }
        if (options.abortController.signal.aborted) throw new Error('aborted');
        yield success;
      });
      return { result: await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk)), aborted };
    };

    const questions = await run(Array.from({ length: 5 }, () => ['ask_user', badQuestion]));
    expect(questions.aborted).toEqual([false, false, false, false, true]);
    expect(questions.result.needsRetry).toBe(true);
    expect(questions.result.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.question });

    const lastQuestion = await run([
      ...Array.from({ length: 4 }, (): ['set_ar_config', unknown] => ['set_ar_config', badConfig]),
      ['ask_user', badQuestion],
    ]);
    expect(lastQuestion.aborted).toEqual([false, false, false, false, true]);
    expect(lastQuestion.result.timeline.at(-1)).toEqual({
      kind: 'error',
      text: MESSAGES.question,
    });

    const lastConfig = await run([
      ...Array.from({ length: 4 }, (): ['ask_user', unknown] => ['ask_user', badQuestion]),
      ['set_ar_config', badConfig],
    ]);
    expect(lastConfig.aborted).toEqual([false, false, false, false, true]);
    expect(lastConfig.result.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.config });
  });

  it('打ち切った後に呼ばれたツールは何も実行せず、文言は 5 回目の誤りの種類のまま', async () => {
    const results: { text: string; isError: boolean; stop: boolean }[] = [];
    const { sdk } = fakeSdk(async function* ({ callTool }) {
      yield* reply();
      for (let i = 0; i < 5; i++)
        await callTool('ask_user', { ...question, text: 'あ'.repeat(201) });
      // SDK が打ち切りの後もツールを呼んだ場合（正しい設定・正しい質問・誤った設定）
      results.push(await callTool('set_ar_config', config));
      results.push(await callTool('ask_user', question));
      results.push(await callTool('set_ar_config', { ...config, title: 'あ'.repeat(41) }));
      yield success;
    });
    const publish = vi.fn(async () => {});
    const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk, { publish }));
    const skipped = { text: TOOL_SKIPPED, isError: true };
    expect(results).toEqual([
      { ...skipped, stop: false },
      { ...skipped, stop: false },
      { ...skipped, stop: false },
    ]);
    expect(publish).not.toHaveBeenCalled();
    expect(result.publishedVersion).toBe(0);
    expect(result.pendingQuestion).toBeNull();
    expect(result.timeline.some((t) => t.kind === 'question')).toBe(false);
    expect(result.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.question });
  });

  it('正しい質問の後に 5 回目の誤りが来たら、質問を取り下げて打ち切る', async () => {
    const before = project({ timeline: [{ kind: 'assistant', text: '前の発言' }] });
    const { sdk } = fakeSdk(async function* ({ callTool }) {
      yield* reply();
      for (let i = 0; i < 4; i++)
        await callTool('set_ar_config', { ...config, title: 'あ'.repeat(41) });
      await callTool('ask_user', question);
      await callTool('set_ar_config', { ...config, title: 'あ'.repeat(41) });
      throw new Error('aborted');
    });
    const result = await runClaudeCodeTurn(before, { kind: 'start' }, deps(sdk));
    expect(result.pendingQuestion).toBeNull();
    expect(result.pendingToolUseId).toBeNull();
    expect(result.timeline.some((t) => t.kind === 'question')).toBe(false);
    expect(result.timeline.at(0)).toEqual({ kind: 'assistant', text: '前の発言' });
    expect(result.needsRetry).toBe(true);
    expect(result.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.config });
  });

  it('取り下げた質問は、次に送る文（再送・発言）の先頭で Claude に伝え、一度伝えたら繰り返さない', async () => {
    const { sdk: givingUp } = fakeSdk(async function* ({ callTool }) {
      yield* reply({ type: 'system', session_id: 's1' });
      for (let i = 0; i < 4; i++)
        await callTool('set_ar_config', { ...config, title: 'あ'.repeat(41) });
      await callTool('ask_user', question);
      await callTool('set_ar_config', { ...config, title: 'あ'.repeat(41) });
      throw new Error('aborted');
    });
    const failed = await runClaudeCodeTurn(
      project({ sessionId: 's1' }),
      { kind: 'text', text: '夜にしたい' },
      deps(givingUp),
    );
    expect(failed.withdrawnQuestion).toBe('時間帯は？');
    const note =
      '（直前に出した質問「時間帯は？」は、誤りが上限に達したため画面に出さずに取り下げました。ユーザーはこの質問を見ていません）\n';
    expect(WITHDRAWN_NOTE('時間帯は？')).toBe(note);

    const sent = async (before: ProjectRecord, input: TurnInput) => {
      const { sdk, calls } = fakeSdk(async function* () {
        yield* reply(block('m', apiUsage(1, 0, 0, 1), [{ type: 'text', text: '了解' }]));
        yield success;
      });
      const after = await runClaudeCodeTurn(before, input, deps(sdk));
      return { prompt: calls[0]?.prompt, after };
    };
    const retried = await sent(failed, { kind: 'retry' });
    expect(retried.prompt).toBe(`${note}夜にしたい`);
    expect(retried.after.withdrawnQuestion).toBeNull();
    // 再送で送り直す文には含めない（届いた知らせを二度送らない）
    expect(retried.after.retryPrompt).toBe('夜にしたい');

    const typed = await sent(failed, { kind: 'text', text: '朝にして' });
    expect(typed.prompt).toBe(`${note}朝にして`);

    const next = await sent(retried.after, { kind: 'text', text: '色は青' });
    expect(next.prompt).toBe('色は青');
  });

  it('取り下げた質問の知らせが Claude Code に届く前に失敗したら、記録を残して次の送信で伝える', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const withdrawn = project({ sessionId: 's1', withdrawnQuestion: '時間帯は？' });
    const { sdk: notStarted } = fakeSdk(async function* () {
      yield* reply();
      throw new Error('Claude Code を起動できない');
    });
    const failed = await runClaudeCodeTurn(
      withdrawn,
      { kind: 'text', text: '朝にして' },
      deps(notStarted),
    );
    expect(failed.needsRetry).toBe(true);
    expect(failed.withdrawnQuestion).toBe('時間帯は？');
    expect(failed.retryPrompt).toBe('朝にして');

    // 会話の始まり（system）やエラーの返答を受け取っただけでは、届いたとみなさない
    const { sdk: loggedOut } = fakeSdk(() =>
      reply(
        { type: 'system', session_id: 's1' },
        {
          type: 'assistant',
          session_id: 's1',
          error: 'authentication_failed',
          message: { id: 'e', usage: { input_tokens: 0, output_tokens: 0 }, content: [] },
        },
      ),
    );
    const unauthorized = await runClaudeCodeTurn(
      withdrawn,
      { kind: 'text', text: '朝にして' },
      deps(loggedOut),
    );
    expect(unauthorized.timeline.at(-1)).toEqual({
      kind: 'error',
      text: CLAUDE_CODE_MESSAGES.credentials,
    });
    expect(unauthorized.withdrawnQuestion).toBe('時間帯は？');

    const { sdk, calls } = fakeSdk(async function* () {
      yield* reply(block('m', apiUsage(1, 0, 0, 1), [{ type: 'text', text: '了解' }]));
      yield success;
    });
    const next = await runClaudeCodeTurn(failed, { kind: 'text', text: '夜景にして' }, deps(sdk));
    expect(calls[0]?.prompt).toBe(`${WITHDRAWN_NOTE('時間帯は？')}夜景にして`);
    expect(next.withdrawnQuestion).toBeNull();
  });

  it('知らせが届いた後に、その送信でまた質問を取り下げたら、新しい質問だけを記録する', async () => {
    const { sdk } = fakeSdk(async function* ({ callTool }) {
      // 知らせを含む文への返答が届いた後で、また質問を取り下げる
      yield* reply(block('m', apiUsage(1, 0, 0, 1)));
      for (let i = 0; i < 4; i++)
        await callTool('set_ar_config', { ...config, title: 'あ'.repeat(41) });
      await callTool('ask_user', { ...question, text: '色は？' });
      await callTool('set_ar_config', { ...config, title: 'あ'.repeat(41) });
      // 打ち切った後にも SDK からメッセージが届く場合
      yield block('m', apiUsage(1, 0, 0, 1));
      throw new Error('aborted');
    });
    const result = await runClaudeCodeTurn(
      project({ sessionId: 's1', withdrawnQuestion: '時間帯は？' }),
      { kind: 'text', text: '朝にして' },
      deps(sdk),
    );
    expect(result.withdrawnQuestion).toBe('色は？');
  });

  it('打ち切っても、この送信で出していない質問（前の送信の質問）は取り下げない', async () => {
    // 質問を出した後に時間切れになり、再送した場合
    const pending = project({
      sessionId: 's1',
      pendingQuestion: question,
      pendingToolUseId: 'q1',
      timeline: [{ kind: 'question', question, answer: null }],
      needsRetry: true,
      retryPrompt: '夜にしたい',
    });
    const { sdk } = fakeSdk(async function* ({ callTool }) {
      yield* reply();
      for (let i = 0; i < 5; i++)
        await callTool('set_ar_config', { ...config, title: 'あ'.repeat(41) });
      throw new Error('aborted');
    });
    const result = await runClaudeCodeTurn(pending, { kind: 'retry' }, deps(sdk));
    expect(result.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.config });
    expect(result.withdrawnQuestion).toBeNull();
    expect(result.pendingQuestion).toEqual(question);
    expect(result.pendingToolUseId).toBe('q1');
    expect(result.timeline.at(0)).toEqual({ kind: 'question', question, answer: null });
  });

  it('正しい書き出しの後に 5 回目の誤りが来たら、書き出しは残して打ち切る', async () => {
    const { sdk } = fakeSdk(async function* ({ callTool }) {
      yield* reply();
      for (let i = 0; i < 4; i++)
        await callTool('set_ar_config', { ...config, title: 'あ'.repeat(41) });
      await callTool('set_ar_config', config);
      await callTool('set_ar_config', { ...config, title: 'あ'.repeat(41) });
      throw new Error('aborted');
    });
    const publish = vi.fn(async () => {});
    const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk, { publish }));
    expect(publish).toHaveBeenCalledTimes(1);
    expect(result.publishedVersion).toBe(1);
    expect(result.config).toEqual(config);
    expect(result.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.config });
  });

  it('誤りが 4 回までなら、続く正しい質問は打ち切らずに出す。2 つ目の質問の誤りは数えない', async () => {
    const aborted: boolean[] = [];
    const results: { text: string; isError: boolean; stop: boolean }[] = [];
    const { sdk } = fakeSdk(async function* ({ callTool, options }) {
      yield* reply();
      for (let i = 0; i < 2; i++) {
        await callTool('set_ar_config', { ...config, title: 'あ'.repeat(41) });
        await callTool('ask_user', { ...question, text: 'あ'.repeat(201) });
      }
      results.push(await callTool('ask_user', question));
      results.push(await callTool('ask_user', question));
      aborted.push(options.abortController.signal.aborted);
      yield success;
    });
    const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
    expect(aborted).toEqual([false]);
    expect(results[1]).toEqual({
      text: '1 回の返答で出せる質問は 1 つだけです。',
      isError: true,
      stop: true,
    });
    expect(result.needsRetry).toBe(false);
    expect(result.pendingQuestion?.text).toBe(question.text);
  });

  it('Claude から届いた質問・設定・発言の文字化けは、SDK の検証の前に元の文字に戻す', async () => {
    // どれも化けたままなら上限（タイトル 40・選択肢 40・質問 200 文字）を超え、戻せば収まる長さ
    const title = 'プラネタリウム展示ツアー体験会へようこそ';
    const label = 'プラネタリウム展示ツアー体験会';
    const asking = 'どれにしますか'.repeat(10);
    const results: { text: string; isError: boolean; stop: boolean }[] = [];
    const { sdk } = fakeSdk(async function* ({ callTool }) {
      yield init;
      results.push(await callTool('set_ar_config', { ...config, title: garble(title) }));
      yield text(garble('できました'));
      results.push(
        await callTool('ask_user', {
          text: garble(asking),
          options: [{ label: garble(label), value: 'a' }],
          multiple: false,
          allowText: true,
        }),
      );
      yield success;
    });
    const publish = vi.fn(async () => {});
    const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk, { publish }));
    expect(results.map((r) => r.isError)).toEqual([false, false]);
    expect(publish).toHaveBeenCalledWith({ ...config, title });
    expect(result.title).toBe(title);
    const pending = result.pendingQuestion as Question;
    expect(pending).toEqual({
      id: pending.id,
      text: asking,
      options: [{ label, value: 'a' }],
      multiple: false,
      allowText: true,
      image: false,
    });
    expect(result.timeline[0]).toEqual({ kind: 'assistant', text: 'できました' });
  });

  it('戻せない並び（途中が欠けた化け・ラテン文字の文）はエラーにせず、そのまま受け付ける', async () => {
    const results: { text: string; isError: boolean; stop: boolean }[] = [];
    const { sdk } = fakeSdk(async function* ({ callTool }) {
      yield init;
      yield text('できましたãƒ');
      results.push(await callTool('set_ar_config', { ...config, title: 'voilà—' }));
      results.push(
        await callTool('ask_user', {
          ...question,
          text: 'Café… にしますか？',
          options: [{ label: 'ツアãƒ', value: 'a' }],
        }),
      );
      yield success;
    });
    const publish = vi.fn(async () => {});
    const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk, { publish }));
    expect(results.map((r) => r.isError)).toEqual([false, false]);
    expect(publish).toHaveBeenCalledWith({ ...config, title: 'voilà—' });
    expect(result.pendingQuestion?.text).toBe('Café… にしますか？');
    expect(result.pendingQuestion?.options).toEqual([{ label: 'ツアãƒ', value: 'a' }]);
    expect(result.timeline[0]).toEqual({ kind: 'assistant', text: 'できましたãƒ' });
  });

  it('質問への回答は、同じ会話に続けて送る', async () => {
    const { sdk, calls } = fakeSdk(() => reply(text('いいですね'), success));
    const result = await runClaudeCodeTurn(
      asked,
      { kind: 'answer', questionId: 'q1', choices: ['night'], text: '' },
      deps(sdk),
    );
    expect(calls[0]?.prompt).toBe('質問「時間帯は？」への回答: 夜');
    expect(calls[0]?.options.resume).toBe('s1');
    expect(result.timeline).toEqual([
      { kind: 'question', question, answer: '夜' },
      { kind: 'user', text: '夜' },
      { kind: 'assistant', text: 'いいですね' },
    ]);
    expect(result.pendingQuestion).toBeNull();
    expect(result.pendingToolUseId).toBeNull();
  });

  it('質問が出ているときの書き込みは、その質問への回答として送る', async () => {
    const { sdk, calls } = fakeSdk(() => reply(text('はい'), success));
    const result = await runClaudeCodeTurn(asked, { kind: 'text', text: '  森  ' }, deps(sdk));
    expect(calls[0]?.prompt).toBe('質問「時間帯は？」への回答: 森');
    expect(result.timeline).toEqual([
      { kind: 'question', question, answer: '森' },
      { kind: 'user', text: '森' },
      { kind: 'assistant', text: 'はい' },
    ]);
  });

  it('質問が出ていなければ書き込みをそのまま送る', async () => {
    const { sdk, calls } = fakeSdk(() => reply(success));
    await runClaudeCodeTurn(project({ sessionId: 's1' }), { kind: 'text', text: '森' }, deps(sdk));
    expect(calls[0]?.prompt).toBe('森');
  });

  it('質問に答えずに画像を送ったら、答えなかったことと画像を伝える', async () => {
    const { sdk, calls } = fakeSdk(() => reply(text('はい'), success));
    const image = { file: 'image-2.png', width: 4096, height: 2048, bytes: 3 * 1024 * 1024 };
    const upload = { kind: 'upload', image, questionId: null } as const;
    const result = await runClaudeCodeTurn(asked, upload, deps(sdk));
    expect(calls[0]?.prompt).toBe(
      `（ユーザーは質問「時間帯は？」には答えず、次のメッセージを送りました）\n${uploadMessage(image)}`,
    );
    expect(result.timeline).toEqual([
      { kind: 'question', question, answer: null },
      { kind: 'notice', text: '画像（4096×2048）をアップロードしました' },
      { kind: 'assistant', text: 'はい' },
    ]);
    expect(result.pendingQuestion).toBeNull();
    const plain = fakeSdk(() => reply(success));
    await runClaudeCodeTurn(project({ sessionId: 's1' }), upload, deps(plain.sdk));
    expect(plain.calls[0]?.prompt).toBe(uploadMessage(image));
  });

  it('手で編集した知らせを送る。質問が出ていれば答えなかったことも伝える', async () => {
    const { sdk, calls } = fakeSdk(() => reply(text('受け取りました'), success));
    const edited = { ...config, title: '星の森' };
    const edit = {
      kind: 'edit',
      target: 'scene',
      before: config,
      config: edited,
      version: 3,
    } as const;
    const result = await runClaudeCodeTurn(
      { ...asked, config: edited, publishedVersion: 3 },
      edit,
      deps(sdk),
    );
    expect(calls[0]?.prompt).toBe(
      `（ユーザーは質問「時間帯は？」には答えず、次のメッセージを送りました）\n${editMessage('scene', config, edited, 3)}`,
    );
    expect(result.timeline).toEqual([
      { kind: 'question', question, answer: null },
      { kind: 'user', text: '3D を手で編集しました' },
      { kind: 'assistant', text: '受け取りました' },
    ]);
    expect(result.pendingQuestion).toBeNull();
    expect(result.needsRetry).toBe(false);
    expect(result.retryPrompt).toBe(calls[0]?.prompt);

    const plain = fakeSdk(() => reply(text('はい'), success));
    await runClaudeCodeTurn(project({ sessionId: 's1' }), edit, deps(plain.sdk));
    expect(plain.calls[0]?.prompt).toBe(editMessage('scene', config, edited, 3));
  });

  it('画像のカードからのアップロードは、その質問への回答として送る', async () => {
    const card: Question = {
      ...question,
      options: [{ label: '画像を使わない', value: 'skip' }],
      allowText: false,
      image: true,
    };
    const cardAsked = {
      ...asked,
      pendingQuestion: card,
      timeline: [{ kind: 'question' as const, question: card, answer: null }],
    };
    const { sdk, calls } = fakeSdk(() => reply(text('ロゴにしました'), success));
    const image = { file: 'image-2.png', width: 512, height: 512, bytes: 40_000 };
    const result = await runClaudeCodeTurn(
      cardAsked,
      { kind: 'upload', image, questionId: 'q1' },
      deps(sdk),
    );
    expect(calls[0]?.prompt).toBe(
      '質問「時間帯は？」への回答: 画像がアップロードされました（ファイル名 image-2.png、512×512）。この質問の用途に、file に "image-2.png" を指定して使ってください。',
    );
    expect(result.timeline).toEqual([
      { kind: 'question', question: card, answer: '画像をアップロードしました（512×512）' },
      { kind: 'user', text: '画像をアップロードしました（512×512）' },
      { kind: 'assistant', text: 'ロゴにしました' },
    ]);
    expect(result.pendingQuestion).toBeNull();
    await expect(
      runClaudeCodeTurn(asked, { kind: 'upload', image, questionId: 'q1' }, deps(sdk)),
    ).rejects.toThrow(new TurnInputError('この質問にはもう答えられません'));
  });

  it('アップロードされていない画像を指した設定は書き出さず、誤りとして返す', async () => {
    const results: { text: string; isError: boolean; stop: boolean }[] = [];
    const { sdk } = fakeSdk(async function* ({ callTool }) {
      results.push(await callTool('set_ar_config', config));
      yield success;
    });
    const publish = vi.fn(async () => {});
    await runClaudeCodeTurn(project({ uploads: [] }), { kind: 'start' }, deps(sdk, { publish }));
    expect(publish).not.toHaveBeenCalled();
    expect(results).toEqual([
      {
        text: '設定に誤りがあります:\n背景の画像 image-1.jpg はアップロードされていません',
        isError: true,
        stop: false,
      },
    ]);
  });

  it('設定を検証して書き出す。画像の背景は設定で指した画像のまま', async () => {
    const results: { text: string; isError: boolean; stop: boolean }[] = [];
    const { sdk } = fakeSdk(async function* ({ callTool }) {
      results.push(await callTool('set_ar_config', config));
      yield success;
    });
    const publish = vi.fn(async () => {});
    const uploads = [
      { file: 'image-1.jpg', width: 2, height: 1, bytes: 1 },
      { file: 'image-2.png', width: 2, height: 1, bytes: 1 },
    ];
    const result = await runClaudeCodeTurn(
      project({ sessionId: 's1', uploads }),
      { kind: 'text', text: '作って' },
      deps(sdk, { publish }),
    );
    const published = config;
    expect(publish).toHaveBeenCalledWith(published);
    expect(results[0]).toEqual({
      text: '書き出しました（バージョン 1）。ユーザーの画面のプレビューが更新されました。',
      isError: false,
      stop: false,
    });
    expect(result).toMatchObject({ config: published, title: '夜の森', publishedVersion: 1 });
  });

  it('設定の誤りと書き出しの失敗はエラーで返す', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const results: { text: string; isError: boolean; stop: boolean }[] = [];
    const { sdk } = fakeSdk(async function* ({ callTool }) {
      results.push(
        await callTool('set_ar_config', { ...config, layout: { type: 'ring', distance: 0 } }),
      );
      results.push(await callTool('set_ar_config', config));
      yield text('直します');
      yield success;
    });
    const publish = vi.fn(async () => {
      throw new Error('disk');
    });
    const result = await runClaudeCodeTurn(
      project({ sessionId: 's1' }),
      { kind: 'text', text: '作って' },
      deps(sdk, { publish }),
    );
    expect(results).toEqual([
      {
        text: '設定に誤りがあります:\nlayout.distance: 1 以上にしてください',
        isError: true,
        stop: false,
      },
      { text: '書き出せませんでした: disk', isError: true, stop: false },
    ]);
    expect(log).toHaveBeenCalledWith(new Error('disk'));
    expect(result.config).toBeNull();
    expect(result.needsRetry).toBe(false);
  });

  it('Error 以外の書き出しの失敗も文にして返す', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const results: { text: string; isError: boolean; stop: boolean }[] = [];
    const { sdk } = fakeSdk(async function* ({ callTool }) {
      results.push(await callTool('set_ar_config', config));
      yield success;
    });
    const publish = vi.fn(async () => {
      throw 'full';
    });
    await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk, { publish }));
    expect(results).toEqual([{ text: '書き出せませんでした: full', isError: true, stop: false }]);
  });

  it('会話の ID の無いメッセージと、文字以外の内容は記録しない', async () => {
    const { sdk } = fakeSdk(() =>
      reply(
        { type: 'stream_event' },
        { type: 'system', subtype: 'status', session_id: 7 },
        {
          type: 'assistant',
          session_id: 's2',
          message: {
            id: 'msg',
            usage: { input_tokens: 0, output_tokens: 0 },
            content: [
              { type: 'thinking', thinking: '考え中' },
              { type: 'text', text: '  ' },
              { type: 'tool_use', id: 't', name: 'x', input: {} },
              { type: 'text', text: 'はい' },
            ],
          },
        },
        success,
      ),
    );
    const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
    expect(result.sessionId).toBe('s1');
    expect(result.timeline).toEqual([{ kind: 'assistant', text: 'はい' }]);
  });

  it('環境変数を渡さなければ process.env を使い、API キーだけ外す', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'dummy-key');
    vi.stubEnv('AR_TEST_MARK', 'on');
    const { sdk, calls } = fakeSdk(() => reply(success));
    const { env: _omit, ...rest } = deps(sdk);
    await runClaudeCodeTurn(project(), { kind: 'start' }, rest);
    const env = calls[0]?.options.env as Record<string, string | undefined>;
    expect(env.AR_TEST_MARK).toBe('on');
    expect('ANTHROPIC_API_KEY' in env).toBe(true);
    expect(env.ANTHROPIC_API_KEY).toBeUndefined();
  });

  it(`設定の誤りが 5 回目になったら打ち切って再送を促す`, async () => {
    const aborted: boolean[] = [];
    const { sdk } = fakeSdk(async function* ({ callTool, options }) {
      yield* reply();
      const signal = options.abortController.signal;
      // 上限・範囲・型・enum の誤りは、どれも R6 の回数に入る
      const wrong = [
        { ...config, title: 'あ'.repeat(41) },
        { ...config, layout: { type: 'ring', distance: 25 } },
        { ...config, objects: [{ shape: 'pyramid', color: '#FFFFFF', label: '' }] },
        { ...config, objects: 'x' },
      ];
      for (const input of wrong) await callTool('set_ar_config', input);
      aborted.push(signal.aborted);
      await callTool('set_ar_config', { layout: { type: 'ring', distance: 0 } });
      aborted.push(signal.aborted);
      throw new Error('aborted');
    });
    const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
    expect(aborted).toEqual([false, true]);
    expect(result.needsRetry).toBe(true);
    expect(result.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.config });
  });

  it('設定の誤りが上限までなら、別の失敗は設定の誤りとして扱わない', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { sdk } = fakeSdk(async function* ({ callTool }) {
      yield* reply();
      for (let i = 0; i < 4; i++)
        await callTool('set_ar_config', { layout: { type: 'ring', distance: 0 } });
      throw new Error('spawn failed');
    });
    const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
    expect(result.timeline.at(-1)).toEqual({
      kind: 'error',
      text: CLAUDE_CODE_MESSAGES.credentials,
    });
  });

  it('設定の誤りが複数あれば 1 行ずつ返す', async () => {
    const results: string[] = [];
    const { sdk } = fakeSdk(async function* ({ callTool }) {
      results.push(
        (
          await callTool('set_ar_config', {
            ...config,
            layout: { type: 'ring', distance: 0 },
            objects: [],
          })
        ).text,
      );
      yield success;
    });
    await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
    expect(results[0]?.split('\n')).toHaveLength(3);
    expect(results[0]?.startsWith('設定に誤りがあります:\n')).toBe(true);
  });

  it('1 つの返答の複数の文は改行でつなぐ', async () => {
    const { sdk } = fakeSdk(() =>
      reply(
        {
          type: 'assistant',
          session_id: 's1',
          message: {
            id: 'msg',
            usage: { input_tokens: 0, output_tokens: 0 },
            content: [
              { type: 'text', text: '一行目' },
              { type: 'text', text: '二行目' },
            ],
          },
        },
        success,
      ),
    );
    const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
    expect(result.timeline).toEqual([{ kind: 'assistant', text: '一行目\n二行目' }]);
  });

  it('質問が出ているのにタイムラインに質問が無くても、回答として送る', async () => {
    const { sdk, calls } = fakeSdk(() => reply(text('はい'), success));
    const orphan = project({ sessionId: 's1', pendingQuestion: question, pendingToolUseId: 'q1' });
    const result = await runClaudeCodeTurn(orphan, { kind: 'text', text: '夜' }, deps(sdk));
    expect(result.timeline).toEqual([
      { kind: 'user', text: '夜' },
      { kind: 'assistant', text: 'はい' },
    ]);
    expect(result.pendingQuestion).toBeNull();
    expect(calls[0]?.prompt).toBe('質問「時間帯は？」への回答: 夜');
  });

  it('質問が出ていなければ、前に答えた質問の回答は変えない', async () => {
    const { sdk } = fakeSdk(() => reply(text('はい'), success));
    const answered = project({
      sessionId: 's1',
      timeline: [{ kind: 'question', question, answer: '夜' }],
    });
    const result = await runClaudeCodeTurn(answered, { kind: 'text', text: '森' }, deps(sdk));
    expect(result.timeline).toEqual([
      { kind: 'question', question, answer: '夜' },
      { kind: 'user', text: '森' },
      { kind: 'assistant', text: 'はい' },
    ]);
  });

  it.each([
    ['ログインしていない（投げる）', 'throw', 'Not logged in · Please run /login'],
    ['認証の失敗（返答のエラー）', 'assistant', 'authentication_failed'],
    ['組織で使えない（返答のエラー）', 'assistant', 'oauth_org_not_allowed'],
  ])('%s は Claude Code の案内を出して再送を促す', async (_label, how, detail) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { sdk } = fakeSdk(async function* () {
      if (how === 'throw') throw new Error(detail);
      yield {
        type: 'assistant',
        session_id: 's1',
        error: detail,
        message: { id: 'msg', usage: { input_tokens: 0, output_tokens: 0 }, content: [] },
      };
      yield {
        type: 'result',
        modelUsage: {},
        subtype: 'success',
        session_id: 's1',
        is_error: true,
      };
    });
    const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
    expect(result.needsRetry).toBe(true);
    expect(result.timeline.at(-1)).toEqual({
      kind: 'error',
      text: CLAUDE_CODE_MESSAGES.credentials,
    });
    expect(result.retryPrompt).toBe(START_MESSAGE);
  });

  it('エラーの返答に入っている SDK の英語の説明は、Claude の発言として出さない', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { sdk } = fakeSdk(() =>
      reply({
        type: 'assistant',
        session_id: 's1',
        error: 'authentication_failed',
        message: {
          id: 'msg',
          usage: { input_tokens: 0, output_tokens: 0 },
          content: [{ type: 'text', text: 'Failed to authenticate. API Error: 401 stub failure' }],
        },
      }),
    );
    const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
    expect(result.timeline).toEqual([{ kind: 'error', text: CLAUDE_CODE_MESSAGES.credentials }]);
    expect(log).toHaveBeenCalledWith([
      { type: 'text', text: 'Failed to authenticate. API Error: 401 stub failure' },
    ]);
  });

  it('Claude Code を起動できないときも、ログインの案内を出して再送を促す', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const cause = new Error('spawn failed');
    const thrown = fakeSdk(async function* () {
      yield init;
      throw cause;
    });
    const first = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(thrown.sdk));
    expect(first.timeline.at(-1)).toEqual({
      kind: 'error',
      text: CLAUDE_CODE_MESSAGES.credentials,
    });
    expect(first.needsRetry).toBe(true);
    expect(first.sessionId).toBe('s1');
    expect(log).toHaveBeenCalledWith(cause);

    const nonError = fakeSdk(async function* () {
      yield* reply();
      throw 'boom';
    });
    const second = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(nonError.sdk));
    expect(second.timeline.at(-1)).toEqual({
      kind: 'error',
      text: CLAUDE_CODE_MESSAGES.credentials,
    });
  });

  it('それ以外の失敗は「受け取れませんでした」と再送', async () => {
    const failed = fakeSdk(() =>
      reply({
        type: 'result',
        modelUsage: {},
        subtype: 'error_max_turns',
        session_id: 's1',
        is_error: true,
      }),
    );
    const second = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(failed.sdk));
    expect(second.needsRetry).toBe(true);
    expect(second.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.failed });

    const assistantError = fakeSdk(() =>
      reply({
        type: 'assistant',
        session_id: 's1',
        error: 'server_error',
        message: { id: 'msg', usage: { input_tokens: 0, output_tokens: 0 }, content: [] },
      }),
    );
    const third = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(assistantError.sdk));
    expect(third.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.failed });

    // 文が出ていても、途中で失敗した返答は再送を促す
    const errorWithText = fakeSdk(() =>
      reply({
        type: 'assistant',
        session_id: 's1',
        error: 'server_error',
        message: {
          id: 'msg',
          usage: { input_tokens: 0, output_tokens: 0 },
          content: [{ type: 'text', text: '途中' }],
        },
      }),
    );
    const fourth = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(errorWithText.sdk));
    expect(fourth.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.failed });
    expect(fourth.timeline.some((item) => item.kind === 'assistant')).toBe(false);

    // 前の返答で文が出ていても、後から失敗が届いたら再送を促す
    const errorAfterText = fakeSdk(() =>
      reply(text('途中'), {
        type: 'assistant',
        session_id: 's1',
        error: 'server_error',
        message: { id: 'msg', usage: { input_tokens: 0, output_tokens: 0 }, content: [] },
      }),
    );
    const late = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(errorAfterText.sdk));
    expect(late.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.failed });
    expect(late.needsRetry).toBe(true);
    expect(fourth.needsRetry).toBe(true);

    const resultAfterText = fakeSdk(() =>
      reply(text('途中'), {
        type: 'result',
        modelUsage: {},
        subtype: 'error_during_execution',
        session_id: 's1',
        is_error: true,
      }),
    );
    const fifth = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(resultAfterText.sdk));
    expect(fifth.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.failed });
  });

  it('文も質問も書き出しも無いまま終わったら「受け取れませんでした」と再送', async () => {
    const { sdk } = fakeSdk(() => reply(init, success));
    const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
    expect(result.timeline).toEqual([{ kind: 'error', text: MESSAGES.failed }]);
    expect(result.needsRetry).toBe(true);
    expect(result.retryPrompt).toBe(START_MESSAGE);
    // 書き出しだけで終わった返答は成功
    const published = fakeSdk(async function* ({ callTool }) {
      await callTool('set_ar_config', config);
      yield success;
    });
    const quiet = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(published.sdk));
    expect(quiet.needsRetry).toBe(false);
    expect(quiet.publishedVersion).toBe(1);
  });

  it('依頼を断られたら（refusal）理由を伝えて終える。再送は出さない', async () => {
    const { sdk } = fakeSdk(() =>
      reply(
        {
          type: 'assistant',
          session_id: 's1',
          message: {
            id: 'msg',
            usage: { input_tokens: 0, output_tokens: 0 },
            content: [],
            stop_reason: 'refusal',
          },
        },
        { type: 'result', modelUsage: {}, subtype: 'success', session_id: 's1', is_error: false },
      ),
    );
    const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
    expect(result.timeline).toEqual([{ kind: 'error', text: MESSAGES.refusal }]);
    expect(result.needsRetry).toBe(false);
  });

  it('Claude Code に送る前に、発言を入れて再送できる状態で保存する', async () => {
    const saved: ProjectRecord[] = [];
    const { sdk } = fakeSdk(() => reply(text('はい'), success));
    const result = await runClaudeCodeTurn(
      project({ sessionId: 's1' }),
      { kind: 'text', text: '森' },
      deps(sdk, {
        checkpoint: async (r) => {
          saved.push(structuredClone(r));
        },
      }),
    );
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      needsRetry: true,
      retryPrompt: '森',
      timeline: [{ kind: 'user', text: '森' }],
    });
    expect(result.needsRetry).toBe(false);
  });

  it('質問を出して止めた返答は、結果がエラーでも成功として扱う', async () => {
    const { sdk } = fakeSdk(async function* ({ callTool }) {
      await callTool('ask_user', question);
      yield {
        type: 'result',
        modelUsage: {},
        subtype: 'error_during_execution',
        session_id: 's1',
        is_error: true,
      };
    });
    const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
    expect(result.needsRetry).toBe(false);
    expect(result.pendingQuestion).not.toBeNull();
  });

  it('時間を過ぎたら打ち切って再送を促す', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { sdk } = fakeSdk(async function* ({ options }) {
      const signal = options.abortController.signal;
      await new Promise((resolve) => signal.addEventListener('abort', resolve));
      throw new Error('aborted');
    });
    const started = Date.now();
    const result = await runClaudeCodeTurn(
      project(),
      { kind: 'start' },
      deps(sdk, { turnTimeoutMs: 30 }),
    );
    expect(Date.now() - started).toBeLessThan(1000);
    expect(result.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.failed });
  });

  it('打ち切った後に SDK が例外を投げずに終わっても、途中までの文で成功にしない', async () => {
    const timedOut = fakeSdk(async function* ({ options }) {
      yield text('途中まで');
      await new Promise((resolve) =>
        options.abortController.signal.addEventListener('abort', resolve),
      );
      yield success;
    });
    const late = await runClaudeCodeTurn(
      project(),
      { kind: 'start' },
      deps(timedOut.sdk, { turnTimeoutMs: 10 }),
    );
    expect(late.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.failed });
    expect(late.needsRetry).toBe(true);

    const tooMany = fakeSdk(async function* ({ callTool }) {
      yield text('作ります');
      for (let i = 0; i < 5; i++)
        await callTool('set_ar_config', { layout: { type: 'ring', distance: 0 } });
      yield success;
    });
    const gaveUp = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(tooMany.sdk));
    expect(gaveUp.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.config });
    expect(gaveUp.needsRetry).toBe(true);

    // 4 回までの誤りなら、直せたものとして続ける
    const four = fakeSdk(async function* ({ callTool }) {
      yield text('作ります');
      for (let i = 0; i < 4; i++)
        await callTool('set_ar_config', { layout: { type: 'ring', distance: 0 } });
      yield success;
    });
    const kept = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(four.sdk));
    expect(kept.needsRetry).toBe(false);
    expect(kept.timeline).toEqual([{ kind: 'assistant', text: '作ります' }]);
  });

  it('既定の打ち切りは 120 秒', async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    const { sdk } = fakeSdk(async function* ({ options }) {
      signal = options.abortController.signal;
      yield success;
    });
    await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
    expect(signal?.aborted).toBe(false);
    vi.advanceTimersByTime(120_000);
    // 終わった返答のタイマーは止めてある（後から打ち切らない）
    expect(signal?.aborted).toBe(false);
    vi.useRealTimers();
  });

  it('再送は前回と同じ内容を送る', async () => {
    const { sdk, calls } = fakeSdk(() => reply(text('はい'), success));
    const result = await runClaudeCodeTurn(
      project({ needsRetry: true, retryPrompt: '森', sessionId: 's1' }),
      { kind: 'retry' },
      deps(sdk),
    );
    expect(calls[0]?.prompt).toBe('森');
    expect(result.needsRetry).toBe(false);
  });

  it.each([
    [
      'もう始まっている',
      project({ sessionId: 's1' }),
      { kind: 'start' },
      '会話はもう始まっています',
    ],
    ['空の書き込み', project(), { kind: 'text', text: '  ' }, 'メッセージが空です'],
    [
      '出ていない質問への回答',
      project(),
      { kind: 'answer', questionId: 'q1', choices: [], text: 'a' },
      'この質問にはもう答えられません',
    ],
    [
      '別の質問への回答',
      asked,
      { kind: 'answer', questionId: 'other', choices: [], text: 'a' },
      'この質問にはもう答えられません',
    ],
    [
      '空の回答',
      asked,
      { kind: 'answer', questionId: 'q1', choices: [], text: '' },
      '選択肢を選ぶか、自由に書いてください',
    ],
    [
      '質問に無い選択肢',
      asked,
      { kind: 'answer', questionId: 'q1', choices: ['noon'], text: '' },
      '回答の形が正しくありません',
    ],
    ['やり直す返答が無い', project(), { kind: 'retry' }, 'やり直す返答はありません'],
    [
      '再送する内容が無い',
      project({ needsRetry: true }),
      { kind: 'retry' },
      'やり直す返答はありません',
    ],
  ] as const)('%s は TurnInputError', async (_label, record, input, message) => {
    const { sdk, calls } = fakeSdk(() => reply(success));
    const error = await runClaudeCodeTurn(record, input as TurnInput, deps(sdk)).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(TurnInputError);
    expect(error).toMatchObject({ message });
    expect(calls).toHaveLength(0);
  });
});
