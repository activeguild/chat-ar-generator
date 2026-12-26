// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { itConfig } from '../../../test/imageTrackingConfig';
import type { Ar360Config } from '../ar360/config';
import { exampleConfig } from '../ar360/examples';
import { imageExample } from '../imageTracking/examples';
import type { ProjectRecord } from '../projects/store';
import type { Question } from '../projects/types';
import { EMPTY_USAGE } from '../projects/usage';
import {
  MAX_CALLS_PER_TURN,
  MESSAGES,
  MODEL,
  type TurnInput,
  TurnInputError,
  uploadMessage,
} from './agent';
import { HIDDEN_REPLY } from './assistantText';
import {
  CLAUDE_CODE_MESSAGES,
  CLAUDE_CODE_PROMPT,
  CLAUDE_CODE_TOOLS,
  type ClaudeCodeDeps,
  type ClaudeCodeSdk,
  runClaudeCodeTurn,
} from './claudeCode';
import { editMessage, restoreMessage, unheardEdit } from './edit';
import {
  FINISH_NOTE,
  FINISH_TEXT,
  NO_MORE_QUESTIONS,
  NO_QUESTIONS_FOR_IDEA,
  ONLY_QUESTIONS_FOR_IDEA,
} from './finish';
import { START_MESSAGE, SYSTEM_PROMPT } from './prompt';
import { READ_COLOR_FIRST, READ_COUNTDOWN_FIRST, READ_FAILURE_FIRST } from './readFirst';
import {
  copyBubble,
  copyMessage,
  exampleBubble,
  exampleMessage,
  IDEA_START,
  ideaBubble,
} from './start';
import { BAD_QUESTION, TOOLS } from './tools';

// 書き出すときに付く種類（arType）を付けておく（付けるのは setConfig のテストで見る）
const config: Ar360Config = {
  arType: 'ar360',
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
    media: [],
    typedTexts: [],
    versions: [],
    backend: 'claude-code',
    usage: EMPTY_USAGE,
    sessionId: null,
    retryPrompt: null,
    sendStart: null,
    ...overrides,
  };
}

const asked = project({
  sessionId: 's1',
  pendingQuestion: question,
  pendingToolUseId: 'q1',
  timeline: [{ kind: 'question', question, answer: null }],
});

type FakeTool = {
  name: string;
  description: string;
  shape: Record<string, unknown>;
  handler: (
    input: unknown,
    extra: unknown,
  ) => Promise<{
    content: { type: string; text: string }[];
    isError?: boolean;
  }>;
};
type Options = Record<string, unknown> & {
  mcpServers: { ar: { tools: FakeTool[] } };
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
};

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

function fakeSdk(script: (ctx: Context) => AsyncGenerator<unknown>) {
  const calls: { prompt: string; options: Options }[] = [];
  const sdk = {
    tool: (
      name: string,
      description: string,
      shape: Record<string, unknown>,
      handler: unknown,
    ) => ({
      name,
      description,
      shape,
      handler,
    }),
    createSdkMcpServer: (o: { name: string; tools: FakeTool[] }) => ({ type: 'sdk', ...o }),
    query: ({ prompt, options }: { prompt: string; options: Options }) => {
      calls.push({ prompt, options });
      const callTool = async (name: string, input: unknown) => {
        const tool = options.mcpServers.ar.tools.find((t) => t.name === name) as FakeTool;
        const result = await tool.handler(input, {});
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
      return script({ prompt, options, callTool });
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
    // リンクに使える URL を数えるため、ユーザーが打った文を残す
    expect(result.typedTexts).toEqual(['森']);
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
  it('画像トラッキングの例から始めたときも、例の設定を伝える文で開始する', async () => {
    const { config: example } = imageExample('cakeMenu');
    const timeline = [{ kind: 'user' as const, text: exampleBubble(example.title) }];
    const base = project({ config: example, publishedVersion: 1, timeline });
    const { sdk, calls } = fakeSdk(() => reply(init, text('はい'), success));
    await runClaudeCodeTurn(base, { kind: 'start' }, deps(sdk));
    expect(calls[0]?.prompt).toBe(exampleMessage(example, 1));
  });

  it('例の設定が Claude に届かないうちに文を送ったら、例の設定を伝える文を前に付ける', async () => {
    const bubble = { kind: 'user' as const, text: '例「空飛ぶ水族館」から始めます' };
    const example = exampleConfig('aquarium');
    const failed = project({
      config: example,
      publishedVersion: 1,
      needsRetry: true,
      retryPrompt: exampleMessage(example, 1),
      timeline: [bubble],
    });
    const { sdk, calls } = fakeSdk(() => reply(init, text('はい'), success));
    const input = { kind: 'text', text: '店名を入れて' } as const;
    const result = await runClaudeCodeTurn(failed, input, deps(sdk));
    const prompt = `${exampleMessage(example, 1)}\n\n店名を入れて`;
    expect(calls[0]?.prompt).toBe(prompt);
    expect(result.retryPrompt).toBe(prompt);

    // 未ログインなどの失敗でも sessionId は付くので、Claude が一度も答えていなければ付ける
    await runClaudeCodeTurn({ ...failed, sessionId: 's1' }, input, deps(sdk));
    expect(calls[1]?.prompt).toBe(prompt);

    // Claude が答えた後と、例から始めていないときは付けない
    const timeline = [bubble, { kind: 'assistant' as const, text: 'できています' }];
    await runClaudeCodeTurn({ ...failed, sessionId: 's1', timeline }, input, deps(sdk));
    expect(calls[2]?.prompt).toBe('店名を入れて');
    await runClaudeCodeTurn(project(), input, deps(sdk));
    expect(calls[3]?.prompt).toBe('店名を入れて');
  });

  it('例の設定が届かないうちに編集画面で確定したら、編集する前の例の設定を編集の知らせの前に付ける', async () => {
    const before = exampleConfig('aquarium');
    const after = { ...before, title: '山田水族館' };
    const failed = project({
      config: after,
      publishedVersion: 2,
      needsRetry: true,
      sessionId: 's1',
      retryPrompt: exampleMessage(before, 1),
      timeline: [{ kind: 'user', text: '例「空飛ぶ水族館」から始めます' }],
    });
    const { sdk, calls } = fakeSdk(() => reply(init, text('はい'), success));
    const input = { kind: 'edit', target: 'lp', before, config: after, version: 2 } as const;
    await runClaudeCodeTurn(failed, input, deps(sdk));
    expect(calls[0]?.prompt).toBe(
      `${exampleMessage(before, 1)}\n\n${editMessage('lp', before, after, 2)}`,
    );
  });

  it('届かなかった開始の依頼の再送では、同じ文を 1 回だけ送る', async () => {
    const example = exampleConfig('aquarium');
    const retryPrompt = exampleMessage(example, 1);
    const failed = project({ config: example, publishedVersion: 1, needsRetry: true, retryPrompt });
    const { sdk, calls } = fakeSdk(() => reply(init, text('はい'), success));
    await runClaudeCodeTurn(failed, { kind: 'retry' }, deps(sdk));
    expect(calls[0]?.prompt).toBe(retryPrompt);
  });

  it('例から始めたプロジェクトでは、例の設定を伝える文で開始し、再送でも同じ文を送る', async () => {
    const example = exampleConfig('aquarium');
    const { sdk, calls } = fakeSdk(() => reply(init, text('できています'), success));
    const result = await runClaudeCodeTurn(
      project({ config: example, publishedVersion: 1 }),
      { kind: 'start' },
      deps(sdk),
    );
    expect(calls[0]?.prompt).toBe(exampleMessage(example, 1));
    expect(result.retryPrompt).toBe(exampleMessage(example, 1));
    expect(result.timeline).toEqual([{ kind: 'assistant', text: 'できています' }]);
  });

  it('前に作った AR を元に始めたプロジェクトでも、開始の文と、届かなかったときに前に付ける文を送る', async () => {
    const config = exampleConfig('aquarium');
    const timeline = [{ kind: 'user' as const, text: copyBubble(config.title) }];
    const copied = project({ config, publishedVersion: 1, timeline });
    const { sdk, calls } = fakeSdk(() => reply(init, text('できています'), success));
    await runClaudeCodeTurn(copied, { kind: 'start' }, deps(sdk));
    expect(calls[0]?.prompt).toBe(copyMessage(config, 1));
    const input = { kind: 'text', text: '店名を変えて' } as const;
    await runClaudeCodeTurn({ ...copied, sessionId: 's1' }, input, deps(sdk));
    expect(calls[1]?.prompt).toBe(`${copyMessage(config, 1)}\n\n店名を変えて`);
  });

  it('作りたいものを書いて始めたら、進め方の文と書いた文を伝える。届く前に文を送ったら前に付ける', async () => {
    const { sdk, calls } = fakeSdk(() => reply(init, text('はい'), success));
    const started = project({ timeline: [{ kind: 'user', text: ideaBubble('夏祭り') }] });
    await runClaudeCodeTurn(started, { kind: 'start' }, deps(sdk));
    expect(calls[0]?.prompt).toBe(`${IDEA_START}\n\n夏祭り`);
    await runClaudeCodeTurn(started, { kind: 'text', text: '色は青で' }, deps(sdk));
    expect(calls[1]?.prompt).toBe(`${IDEA_START}\n\n夏祭り\n\n色は青で`);
  });

  it('書いて始めた開始がログインしていなくて失敗しても、再送・続きの文で書いた文が 1 回だけ渡る', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const started = project({ timeline: [{ kind: 'user', text: ideaBubble('夏祭り') }] });
    const broken = fakeSdk(() =>
      reply(init, { ...text('Invalid API key'), error: 'authentication_failed' }, success),
    );
    const failed = await runClaudeCodeTurn(started, { kind: 'start' }, deps(broken.sdk));
    expect(failed.needsRetry).toBe(true);
    const { sdk, calls } = fakeSdk(() => reply(init, text('はい'), success));
    await runClaudeCodeTurn(failed, { kind: 'retry' }, deps(sdk));
    await runClaudeCodeTurn(failed, { kind: 'text', text: '色は青で' }, deps(sdk));
    expect(calls.map((c) => c.prompt)).toEqual([
      `${IDEA_START}\n\n夏祭り`,
      `${IDEA_START}\n\n夏祭り\n\n色は青で`,
    ]);
  });

  describe('作りたいものを書いて始めたら、質問せずに作りきる（start-from-idea.md）', () => {
    const started = project({ timeline: [{ kind: 'user', text: ideaBubble('夏祭り') }] });
    const ask = { text: 'これでよいですか？', options: [], multiple: false, allowText: true };
    const opening = {
      text: '何を作りますか？',
      options: [],
      multiple: false,
      allowText: false,
      questions: ['用途', '雰囲気', 'オブジェクト', '機能'].map((label) => ({
        label,
        text: `${label}は？`,
        options: [],
        multiple: false,
        allowText: true,
      })),
    };

    it('質問は断り、書き出しと文で終わる（R3）', async () => {
      const replies: object[] = [];
      const { sdk } = fakeSdk(async function* ({ callTool }) {
        replies.push(await callTool('ask_user', ask));
        await callTool('set_ar_config', config);
        replies.push(await callTool('ask_user', ask));
        yield* reply(init, text('お任せで作りました'), success);
      });
      const result = await runClaudeCodeTurn(started, { kind: 'start' }, deps(sdk));
      const refused = { text: NO_QUESTIONS_FOR_IDEA, isError: true, stop: false };
      expect(replies).toEqual([{ ...refused, text: ONLY_QUESTIONS_FOR_IDEA }, refused]);
      expect(result.publishedVersion).toBe(1);
      expect(result.pendingQuestion).toBeNull();
      expect(result.timeline.at(-1)).toMatchObject({
        kind: 'assistant',
        text: 'お任せで作りました',
      });
    });

    it('質問を断られた後に何も言わずに終わったら、書き出していれば締めの文、いなければ再送を出す（R3・R5）', async () => {
      for (const writes of [[config], []]) {
        const { sdk } = fakeSdk(async function* ({ callTool }) {
          for (const input of writes) await callTool('set_ar_config', input);
          await callTool('ask_user', ask);
          yield* reply(init, success);
        });
        const result = await runClaudeCodeTurn(started, { kind: 'start' }, deps(sdk));
        expect(result.needsRetry).toBe(writes.length === 0);
        expect(result.timeline.at(-1)).toMatchObject(
          writes.length === 0
            ? { kind: 'error', text: MESSAGES.failed }
            : {
                kind: 'assistant',
                text: 'お任せで作りました。変えたいところがあれば、いつでも教えてください。',
              },
        );
      }
    });

    it('かざす画像のカードは出し、届いたら質問せずに作りきる（R10）', async () => {
      const target = {
        ...ask,
        text: 'かざす画像を送ってください',
        allowText: false,
        image: true,
        purpose: 'target',
      };
      const asking = fakeSdk(async function* ({ callTool }) {
        await callTool('ask_user', target);
        yield* reply(init, success);
      });
      const asked = await runClaudeCodeTurn(
        { ...started, uploads: [] },
        { kind: 'start' },
        deps(asking.sdk),
      );
      expect(asked.pendingQuestion).toMatchObject({ purpose: 'target' });
      const image = {
        file: 'image-1.jpg',
        width: 1200,
        height: 1600,
        bytes: 1,
        target: { features: 9 },
      };
      const prompts: string[] = [];
      const { sdk } = fakeSdk(async function* ({ prompt, callTool }) {
        prompts.push(prompt);
        await callTool('ask_user', ask);
        await callTool('ask_user', target);
        const { arType: _, ...input } = itConfig;
        await callTool('set_image_tracking_config', input);
        yield* reply(init, text('作りました'), success);
      });
      const questionId = asked.pendingQuestion?.id ?? '';
      const sent = {
        ...asked,
        uploads: [image],
        media: [{ file: 'video-1.mp4', kind: 'video' as const, bytes: 1000, seconds: 30 }],
        typedTexts: ['https://example.com/product'],
      };
      const result = await runClaudeCodeTurn(
        sent,
        { kind: 'upload', image, questionId },
        deps(sdk),
      );
      expect(prompts[0]).toContain('聞かずにこのまま使い');
      expect(result.pendingQuestion).toBeNull();
      expect(result.publishedVersion).toBe(1);
    });

    it('質問を断られた後に文で聞いて終わったら、答えた後も質問せずに作りきる（R5）', async () => {
      const first = fakeSdk(async function* ({ callTool }) {
        await callTool('ask_user', ask);
        yield* reply(init, text('和風と洋風のどちらにしますか？'), success);
      });
      const stopped = await runClaudeCodeTurn(started, { kind: 'start' }, deps(first.sdk));
      expect(stopped.needsRetry).toBe(false);
      const { sdk, calls } = fakeSdk(async function* ({ callTool }) {
        await callTool('ask_user', ask);
        await callTool('set_ar_config', config);
        yield* reply(init, text('できました'), success);
      });
      const result = await runClaudeCodeTurn(stopped, { kind: 'text', text: '和風で' }, deps(sdk));
      expect(calls[0]?.prompt).toBe('和風で');
      expect(result.pendingQuestion).toBeNull();
      expect(result.publishedVersion).toBe(1);
    });

    const published = { publishedVersion: 1, pendingQuestion: null, needsRetry: false };
    const making: Parameters<typeof fakeSdk>[0] = async function* ({ callTool }) {
      await callTool('ask_user', ask);
      await callTool('set_ar_config', config);
      yield* reply(init, text('できました'), success);
    };

    it('失敗の再送・断られた後の別の内容でも、質問せずに作りきる。作りきった後は質問する（R3・R5）', async () => {
      const silent = fakeSdk(async function* ({ callTool }) {
        await callTool('ask_user', ask);
        yield* reply(init, success);
      });
      const failed = await runClaudeCodeTurn(started, { kind: 'start' }, deps(silent.sdk));
      const refusing = fakeSdk(() =>
        reply(init, { type: 'system', subtype: 'model_refusal_no_fallback' }, success),
      );
      const refused = await runClaudeCodeTurn(started, { kind: 'start' }, deps(refusing.sdk));
      expect(refused.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.refusal });
      const { sdk } = fakeSdk(making);
      const made = await runClaudeCodeTurn(failed, { kind: 'retry' }, deps(sdk));
      expect(made).toMatchObject(published);
      const other: TurnInput = { kind: 'text', text: '花火の AR' };
      expect(await runClaudeCodeTurn(refused, other, deps(sdk))).toMatchObject(published);
      const asking = fakeSdk(async function* ({ callTool }) {
        await callTool('ask_user', ask);
        yield* reply(init, success);
      });
      const next = await runClaudeCodeTurn(made, other, deps(asking.sdk));
      expect(next.pendingQuestion?.text).toBe('これでよいですか？');
    });

    it('書き出しに失敗したまま「作りました」と文で終わったら、失敗にする（R5）', async () => {
      const { sdk } = fakeSdk(async function* ({ callTool }) {
        await callTool('ask_user', ask);
        await callTool('set_ar_config', { ...config, layout: { type: 'ring', distance: 0 } });
        yield* reply(init, text('お任せで作りました'), success);
      });
      const failed = await runClaudeCodeTurn(started, { kind: 'start' }, deps(sdk));
      expect(failed.needsRetry).toBe(true);
    });

    it('形の合わない書き出しを SDK が断り、ツールに届かないまま文で終わっても、失敗にする（R5）', async () => {
      const said = text('お任せで作りました');
      const call = { type: 'tool_use', id: 't1', name: CLAUDE_CODE_TOOLS.setArConfig, input: {} };
      const tried = { ...said, message: { ...said.message, id: 'msg0', content: [call] } };
      const { sdk } = fakeSdk(() => reply(init, tried, said, success));
      const failed = await runClaudeCodeTurn(started, { kind: 'start' }, deps(sdk));
      expect(failed.needsRetry).toBe(true);
      expect(failed.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.failed });
    });

    it('開始も画像の添付も届かずに失敗した後の文に、書いた文と画像を 1 回ずつ付ける（R5）', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const image = { file: 'image-7.jpg', width: 100, height: 100, bytes: 1 };
      const down = fakeSdk(async function* () {
        yield init;
        throw new Error('spawn failed');
      });
      let record = await runClaudeCodeTurn(started, { kind: 'start' }, deps(down.sdk));
      const upload: TurnInput = { kind: 'upload', image, questionId: null };
      record = await runClaudeCodeTurn(record, upload, deps(down.sdk));
      const { sdk, calls } = fakeSdk(() => reply(init, text('はい'), success));
      await runClaudeCodeTurn(record, { kind: 'text', text: '色は青で' }, deps(sdk));
      expect(calls[0]?.prompt.split('夏祭り')).toHaveLength(2);
      expect(calls[0]?.prompt.split('ファイル名 image-7.jpg')).toHaveLength(2);
      expect(calls[0]?.prompt).toMatch(/色は青で$/);
    });

    it('かざす画像のカードに文を送ると、出し直しは 1 度だけで、画像が無ければ質問せずに作りきる（R10）', async () => {
      const target = { ...ask, allowText: false, image: true, purpose: 'target' };
      const showing = fakeSdk(async function* ({ callTool }) {
        await callTool('ask_user', target);
        yield* reply(init, text('大丈夫です'), success);
      });
      const typed: TurnInput = { kind: 'text', text: 'スマホの写真でもいい？' };
      const first = await runClaudeCodeTurn(
        { ...started, uploads: [] },
        { kind: 'start' },
        deps(showing.sdk),
      );
      const again = await runClaudeCodeTurn(first, typed, deps(showing.sdk));
      expect(again.pendingQuestion?.purpose).toBe('target');
      expect((await runClaudeCodeTurn(again, typed, deps(showing.sdk))).pendingQuestion).toBeNull();
      const { sdk } = fakeSdk(making);
      const none: TurnInput = { kind: 'text', text: '画像はまだ無いです' };
      const uploads = project().uploads;
      expect(await runClaudeCodeTurn({ ...first, uploads }, none, deps(sdk))).toMatchObject(
        published,
      );
    });

    it('画像を送った返答が届かずに失敗し、再送せずに文を送っても、届いた画像を伝える（R10）', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const image = {
        file: 'image-7.jpg',
        width: 1200,
        height: 1600,
        bytes: 1,
        target: { features: 900 },
      };
      const question = {
        id: 'q1',
        text: 'かざす画像を送ってください',
        options: [],
        multiple: false,
        allowText: false,
        image: true,
        purpose: 'target' as const,
      };
      const waiting = project({
        timeline: [...started.timeline, { kind: 'question', question, answer: null }],
        pendingQuestion: question,
        pendingToolUseId: 'q1',
        finishing: true,
        sessionId: 's1',
        uploads: [image],
      });
      const down = fakeSdk(async function* () {
        yield init;
        throw new Error('spawn failed');
      });
      const upload: TurnInput = { kind: 'upload', image, questionId: 'q1' };
      const failed = await runClaudeCodeTurn(waiting, upload, deps(down.sdk));
      const { sdk, calls } = fakeSdk(() => reply(init, text('はい'), success));
      await runClaudeCodeTurn(failed, { kind: 'text', text: '青くして' }, deps(sdk));
      expect(calls[0]?.prompt).toBe(`${failed.retryPrompt}\n\n青くして`);
      expect(calls[0]?.prompt).toContain('image-7.jpg');
    });

    it('何を作りたいか読み取れないときの最初の 4 問は、断った後でも出す（R8）', async () => {
      const { sdk } = fakeSdk(async function* ({ callTool }) {
        await callTool('ask_user', ask);
        await callTool('ask_user', opening);
        yield* reply(init, success);
      });
      const result = await runClaudeCodeTurn(started, { kind: 'start' }, deps(sdk));
      expect(result.pendingQuestion?.parts).toHaveLength(4);
      expect(result.timeline.at(-1)?.kind).toBe('question');
      const asking = fakeSdk(async function* ({ callTool }) {
        await callTool('ask_user', ask);
        yield* reply(init, success);
      });
      const parts = opening.questions.map((_, i) => ({ choices: [], text: i === 0 ? '宣伝' : '' }));
      const questionId = result.pendingQuestion?.id ?? '';
      const answer: TurnInput = { kind: 'answer', questionId, choices: [], text: '', parts };
      const next = await runClaudeCodeTurn(result, answer, deps(asking.sdk));
      expect(next.pendingQuestion?.text).toBe('これでよいですか？');
    });
  });

  it('書いた文が断られたら、次の送信に書いた文を付けない', async () => {
    const refusal = text('');
    const refusing = fakeSdk(() =>
      reply(
        init,
        { ...refusal, message: { ...refusal.message, content: [], stop_reason: 'refusal' } },
        success,
      ),
    );
    const { sdk, calls } = fakeSdk(() => reply(init, text('はい'), success));
    const started = project({ timeline: [{ kind: 'user', text: ideaBubble('だめな依頼') }] });
    const refused = await runClaudeCodeTurn(started, { kind: 'start' }, deps(refusing.sdk));
    expect(refused.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.refusal });
    await runClaudeCodeTurn(refused, { kind: 'text', text: '花火の AR' }, deps(sdk));
    expect(calls[0]?.prompt).toBe('花火の AR');
  });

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
      allowedTools: [
        CLAUDE_CODE_TOOLS.askUser,
        CLAUDE_CODE_TOOLS.setArConfig,
        CLAUDE_CODE_TOOLS.setImageTrackingConfig,
      ],
      permissionMode: 'dontAsk',
      settingSources: [],
      persistSession: true,
      cwd: '/work',
      // ログインしているアカウントで動かす（.env.local の API キーを Claude Code に渡さない）
      env: { PATH: '/bin', HOME: '/home/a', ANTHROPIC_API_KEY: undefined },
    });
    expect(options.resume).toBeUndefined();
    expect(options.abortController).toBeInstanceOf(AbortController);
    expect(options.mcpServers.ar.tools.map((t) => t.name)).toEqual([
      'ask_user',
      'set_ar_config',
      'set_image_tracking_config',
    ]);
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
      setImageTrackingConfig: 'mcp__ar__set_image_tracking_config',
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
      text: '質問の形が正しくありません。text は 1〜200 文字、選択肢は 8 個まで（label と value は各 1〜40 文字。value は重ねない。colors は #RRGGBB を 1〜5 色で、付けた質問と、value が look-・season-・partseason- で始まる質問の文と label には色コードを書かない。value が shape-・particle-・pattern-・frame-・sound-・tapsound-・layout-・season-・partseason-・lpblock-・lphead-・lpgo-・tapburst-・tapfall-・foundlight-・motion-・entrance-・appear-・look-・preset- のどれかで始まる質問の文と label には、その前置きを書かない。value が look-・particle-・pattern-・frame-・sound-・tapsound-・layout-・season-・partseason-・lphead-・lpgo-・tapburst-・tapfall-・foundlight-・motion-・entrance-・appear- で始まる選択肢を出すときは multiple を false にし、look-・pattern-・frame-・sound-・tapsound-・layout-・season-・partseason-・lpblock-・lphead-・lpgo-・tapburst-・tapfall-・foundlight-・motion-・entrance-・appear- の選択肢には colors を付けず、season- と partseason-、lphead- と lpgo-、tapburst- と tapfall- は 1 つの質問に混ぜない）、選択肢か自由記述のどちらかが必要です。questions を使うときは 2〜4 個、見出しは 1〜20 文字で重ならないようにし、text の側には選択肢・複数選択・自由記述・画像を付けません。アップロードのカード（image: true）には purpose（lp・background・target・video・audio のどれか）が必要です。',
      isError: true,
      stop: false,
    });
    expect(result.pendingQuestion).toBeNull();
  });

  it('日本語を含まない発言（英語の段取りのメモ）は画面に出さない（決定 130）', async () => {
    const { sdk } = fakeSdk(() =>
      reply(text('Next: layout question.'), text('いいですね'), text('Next: LP design.'), success),
    );
    const result = await runClaudeCodeTurn(
      asked,
      { kind: 'answer', questionId: 'q1', choices: ['night'], text: '' },
      deps(sdk),
    );
    expect(result.timeline).toEqual([
      { kind: 'question', question, answer: '夜' },
      { kind: 'user', text: '夜' },
      { kind: 'assistant', text: 'いいですね' },
    ]);
    // 選択肢を押しただけの回答は、打った文として残さない
    expect(result.typedTexts).toEqual([]);
  });

  it('日本語を含まない返答だけで終わっても、ターンは失敗にしない（決定 130）', async () => {
    const { sdk } = fakeSdk(() => reply(text('Sure, done.'), success));
    const result = await runClaudeCodeTurn(
      asked,
      { kind: 'answer', questionId: 'q1', choices: ['night'], text: '' },
      deps(sdk),
    );
    expect(result.timeline).toEqual([
      { kind: 'question', question, answer: '夜' },
      { kind: 'user', text: '夜' },
      { kind: 'assistant', text: HIDDEN_REPLY },
    ]);
  });

  it('景色の見本を選んだ回答には、Claude にだけ景色の id を添える（scene-choice-samples.md の R7）', async () => {
    const { sdk, calls } = fakeSdk(() => reply(text('夕焼けの海辺にしました'), success));
    const scenes = { ...question, options: [{ label: '海辺：明るい', value: 'beach-sunset' }] };
    const result = await runClaudeCodeTurn(
      {
        ...asked,
        pendingQuestion: scenes,
        timeline: [{ kind: 'question', question: scenes, answer: null }],
      },
      { kind: 'answer', questionId: 'q1', choices: ['beach-sunset'], text: '' },
      deps(sdk),
    );
    expect(calls[0]?.prompt).toContain(
      '質問「時間帯は？」への回答: 海辺：明るい\n（選んだ見本の景色の id: beach-sunset。',
    );
    expect(result.timeline.slice(0, 2)).toEqual([
      { kind: 'question', question: scenes, answer: '海辺：明るい' },
      { kind: 'user', text: '海辺：明るい' },
    ]);
  });

  it('型の見本を選んだ回答には、Claude にだけプリセットの値を添える（preset-choice-samples.md の R4）', async () => {
    const { sdk, calls } = fakeSdk(() => reply(text('宝探しにしました'), success));
    const presets = { ...question, options: [{ label: 'わくわく', value: 'preset-treasureHunt' }] };
    const result = await runClaudeCodeTurn(
      {
        ...asked,
        pendingQuestion: presets,
        timeline: [{ kind: 'question', question: presets, answer: null }],
      },
      { kind: 'answer', questionId: 'q1', choices: ['preset-treasureHunt'], text: '' },
      deps(sdk),
    );
    expect(calls[0]?.prompt).toContain(
      '質問「時間帯は？」への回答: わくわく\n（選んだ見本のプリセットの値: treasureHunt。',
    );
    expect(result.timeline.slice(0, 2)).toEqual([
      { kind: 'question', question: presets, answer: 'わくわく' },
      { kind: 'user', text: 'わくわく' },
    ]);
  });

  it('形の見本を選んだ回答には、Claude にだけ形の値を添える（shape-choice-samples.md の R4）', async () => {
    const { sdk, calls } = fakeSdk(() => reply(text('星にしました'), success));
    const shapes = { ...question, options: [{ label: 'きらきら', value: 'shape-star' }] };
    const result = await runClaudeCodeTurn(
      {
        ...asked,
        pendingQuestion: shapes,
        timeline: [{ kind: 'question', question: shapes, answer: null }],
      },
      { kind: 'answer', questionId: 'q1', choices: ['shape-star'], text: '' },
      deps(sdk),
    );
    expect(calls[0]?.prompt).toContain(
      '質問「時間帯は？」への回答: きらきら\n（選んだ見本の形の shape: star。',
    );
    expect(result.timeline.slice(0, 2)).toEqual([
      { kind: 'question', question: shapes, answer: 'きらきら' },
      { kind: 'user', text: 'きらきら' },
    ]);
  });

  it('演出の見本を選んだ回答には、Claude にだけ演出の値を添える（ambient-choice-samples.md の R4）', async () => {
    const { sdk, calls } = fakeSdk(() => reply(text('雪にしました'), success));
    const ambients = { ...question, options: [{ label: 'しずかに', value: 'particle-snow' }] };
    const result = await runClaudeCodeTurn(
      {
        ...asked,
        pendingQuestion: ambients,
        timeline: [{ kind: 'question', question: ambients, answer: null }],
      },
      { kind: 'answer', questionId: 'q1', choices: ['particle-snow'], text: '' },
      deps(sdk),
    );
    expect(calls[0]?.prompt).toContain(
      '質問「時間帯は？」への回答: しずかに\n（選んだ見本の周囲の演出の type: snow。',
    );
    expect(result.timeline.slice(0, 2)).toEqual([
      { kind: 'question', question: ambients, answer: 'しずかに' },
      { kind: 'user', text: 'しずかに' },
    ]);
  });

  it('模様の見本を選んだ回答には、Claude にだけ模様の値を添える（pattern-choice-samples.md の R4）', async () => {
    const { sdk, calls } = fakeSdk(() => reply(text('敷きました'), success));
    const patterns = { ...question, options: [{ label: 'しずかに', value: 'pattern-waves' }] };
    const result = await runClaudeCodeTurn(
      {
        ...asked,
        pendingQuestion: patterns,
        timeline: [{ kind: 'question', question: patterns, answer: null }],
      },
      { kind: 'answer', questionId: 'q1', choices: ['pattern-waves'], text: '' },
      deps(sdk),
    );
    expect(calls[0]?.prompt).toContain(
      '質問「時間帯は？」への回答: しずかに\n（選んだ見本の LP の背景の模様の lp.pattern: waves。',
    );
    expect(result.timeline.slice(0, 2)).toEqual([
      { kind: 'question', question: patterns, answer: 'しずかに' },
      { kind: 'user', text: 'しずかに' },
    ]);
  });

  it('枠の見本を選んだ回答には、Claude にだけ枠の値を添える（photo-frame-choice-samples.md の R4）', async () => {
    const { sdk, calls } = fakeSdk(() => reply(text('付けました'), success));
    const frames = { ...question, options: [{ label: 'しずかに', value: 'frame-sakura' }] };
    const result = await runClaudeCodeTurn(
      {
        ...asked,
        pendingQuestion: frames,
        timeline: [{ kind: 'question', question: frames, answer: null }],
      },
      { kind: 'answer', questionId: 'q1', choices: ['frame-sakura'], text: '' },
      deps(sdk),
    );
    expect(calls[0]?.prompt).toContain(
      '質問「時間帯は？」への回答: しずかに\n（選んだ見本の写真の枠の ui.photoFrame: sakura。',
    );
    expect(result.timeline.slice(0, 2)).toEqual([
      { kind: 'question', question: frames, answer: 'しずかに' },
      { kind: 'user', text: 'しずかに' },
    ]);
  });

  it('見た目の見本を選んだ回答には、Claude にだけLP の値を添える（look-choice-samples.md の R4）', async () => {
    const { sdk, calls } = fakeSdk(() => reply(text('和にしました'), success));
    const looks = { ...question, options: [{ label: '落ち着いた感じ', value: 'look-japanese' }] };
    const result = await runClaudeCodeTurn(
      {
        ...asked,
        pendingQuestion: looks,
        timeline: [{ kind: 'question', question: looks, answer: null }],
      },
      { kind: 'answer', questionId: 'q1', choices: ['look-japanese'], text: '' },
      deps(sdk),
    );
    expect(calls[0]?.prompt).toContain(
      '質問「時間帯は？」への回答: 落ち着いた感じ\n（選んだ見本の LP の見た目: {"background":{"type":"solid","color":"#F7F2E7"},"textColor":"#2A2A2A","buttonColor":"#B3312D"',
    );
    expect(result.timeline.slice(0, 2)).toEqual([
      { kind: 'question', question: looks, answer: '落ち着いた感じ' },
      { kind: 'user', text: '落ち着いた感じ' },
    ]);
  });

  it('色の見本を選んだ回答には、Claude にだけ色を添える（color-choice-samples.md の R4）', async () => {
    const { sdk, calls } = fakeSdk(() => reply(text('紺と金にしました'), success));
    const options = [{ label: '紺と金', value: 'navy', colors: ['#14213D', '#FCA311'] }];
    const colors = { ...question, options };
    const result = await runClaudeCodeTurn(
      {
        ...asked,
        pendingQuestion: colors,
        timeline: [{ kind: 'question', question: colors, answer: null }],
      },
      { kind: 'answer', questionId: 'q1', choices: ['navy'], text: 'ボタンは赤に' },
      deps(sdk),
    );
    expect(calls[0]?.prompt).toContain(
      '質問「時間帯は？」への回答: 紺と金 / ボタンは赤に\n（選んだ見本の色: 「紺と金」= #14213D・#FCA311。',
    );
    expect(calls[0]?.prompt).toContain('そこだけは書かれたとおりにする');
    expect(result.timeline.slice(0, 2)).toEqual([
      { kind: 'question', question: colors, answer: '紺と金 / ボタンは赤に' },
      { kind: 'user', text: '紺と金 / ボタンは赤に' },
    ]);
  });

  it('色の見本の答えの返答が失敗しても、再送で同じ色が届く', async () => {
    const options = [{ label: '紺と金', value: 'navy', colors: ['#14213D', '#FCA311'] }];
    const failing = fakeSdk(() => {
      throw new Error('down');
    });
    const failed = await runClaudeCodeTurn(
      { ...asked, pendingQuestion: { ...question, options } },
      { kind: 'answer', questionId: 'q1', choices: ['navy'], text: '' },
      deps(failing.sdk),
    );
    expect(failed.needsRetry).toBe(true);
    const { sdk, calls } = fakeSdk(() => reply(text('紺と金にしました'), success));
    await runClaudeCodeTurn(failed, { kind: 'retry' }, deps(sdk));
    expect(calls[0]?.prompt).toContain('「紺と金」= #14213D・#FCA311。');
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

  it('季節・行事を選ぶ質問には、一緒に変わる物を足し、並べ方の断りは最後のままにする（season-choice-samples.md の R5）', async () => {
    const aquarium = exampleConfig('aquarium');
    const { sdk } = fakeSdk(async function* ({ callTool }) {
      await callTool('ask_user', {
        text: 'どの季節に合わせますか？',
        options: [
          { label: 'クリスマス', value: 'season-christmas' },
          { label: 'らせん', value: 'layout-spiral' },
        ],
        multiple: false,
        allowText: true,
      });
      yield success;
    });
    const result = await runClaudeCodeTurn(
      {
        ...project(),
        config: {
          ...aquarium,
          layout: { type: 'manual' },
          lp: { ...aquarium.lp, background: { type: 'blurredPanorama' } },
        },
      },
      { kind: 'text', text: '季節に合わせたい' },
      deps(sdk),
    );
    expect(result.pendingQuestion?.text).toBe(
      'どの季節に合わせますか？ 季節に合う音も流れます。開始画面の背景も、同じ景色に変わります。 いまは物を 1 つずつ好きな場所に置いているので、並べ方を選ぶと、置いた場所が変わります。',
    );
  });

  it('AR の種類と違う季節・行事の見本を出そうとしたら、断って作り直させる（season-choice-samples.md の R2）', async () => {
    const season = (value: string) => ({
      text: 'どの季節に合わせますか？',
      options: [{ label: 'クリスマス', value }],
      multiple: false,
      allowText: true,
    });
    const results: object[] = [];
    const { sdk } = fakeSdk(async function* ({ callTool }) {
      results.push(await callTool('ask_user', season('season-christmas')));
      await callTool('ask_user', season('partseason-christmas'));
      yield success;
    });
    const result = await runClaudeCodeTurn(
      { ...project(), config: itConfig },
      { kind: 'text', text: '季節に合わせたい' },
      deps(sdk),
    );
    expect(results[0]).toEqual({
      text: 'いまの AR は画像トラッキングです。季節・行事の選択肢の value は partseason- で始めてください。',
      isError: true,
      stop: false,
    });
    expect(result.pendingQuestion?.options[0]?.value).toBe('partseason-christmas');
  });

  it('手で置いた物の並べ方を選ぶ質問には、位置が変わることを足して出す（layout-choice-samples.md の R5）', async () => {
    const { sdk } = fakeSdk(async function* ({ callTool }) {
      await callTool('ask_user', {
        text: 'どの並べ方にしますか？',
        options: [{ label: 'らせん', value: 'layout-spiral' }],
        multiple: false,
        allowText: true,
      });
      yield success;
    });
    const config = { ...exampleConfig('aquarium'), layout: { type: 'manual' } as const };
    const result = await runClaudeCodeTurn(
      { ...project(), config },
      { kind: 'text', text: '並べ方を変えたい' },
      deps(sdk),
    );
    expect(result.pendingQuestion?.text).toBe(
      'どの並べ方にしますか？ いまは物を 1 つずつ好きな場所に置いているので、並べ方を選ぶと、置いた場所が変わります。',
    );
    expect(result.timeline.at(-1)).toMatchObject({
      kind: 'question',
      question: result.pendingQuestion,
    });
  });

  it('ask_user の questions からまとめた質問を出し、形の誤り（見出しの重複）は出し直させる', async () => {
    const part = (label: string) => ({
      label,
      text: `${label}は？`,
      options: [],
      multiple: false,
      allowText: true,
    });
    const head = { text: '土台を教えてください', options: [], multiple: false, allowText: false };
    const results: { text: string; isError: boolean; stop: boolean }[] = [];
    const { sdk } = fakeSdk(async function* ({ callTool }) {
      results.push(await callTool('ask_user', { ...head, questions: [part('a'), part('a')] }));
      results.push(
        await callTool('ask_user', { ...head, questions: [part('用途'), part('機能')] }),
      );
      yield success;
    });
    const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
    expect(results[0]).toEqual({ text: BAD_QUESTION, isError: true, stop: false });
    expect(results[1]?.isError).toBe(false);
    const pending = result.pendingQuestion as Question;
    expect(pending).toEqual({
      id: pending.id,
      ...head,
      image: false,
      parts: [part('用途'), part('機能')],
    });
  });

  it('ask_user の画像のカードに用途が無ければ出さず、出し直させる', async () => {
    const card = {
      text: '360 度の写真を選んでください',
      options: [],
      multiple: false,
      allowText: false,
      image: true,
    };
    const results: { text: string; isError: boolean; stop: boolean }[] = [];
    const { sdk } = fakeSdk(async function* ({ callTool }) {
      results.push(await callTool('ask_user', card));
      results.push(await callTool('ask_user', { ...card, purpose: 'background' }));
      yield success;
    });
    const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
    expect(results[0]).toEqual({ text: BAD_QUESTION, isError: true, stop: false });
    expect(results[1]).toEqual({
      text: '質問を画面に出しました。ユーザーの回答は次のメッセージで届きます。',
      isError: false,
      stop: true,
    });
    const pending = result.pendingQuestion as Question;
    expect(pending).toEqual({
      id: pending.id,
      ...card,
      options: [{ label: '画像を使わない', value: 'skip' }],
      purpose: 'background',
    });
  });

  it('set_ar_config の道具の形は撮影ボタン（ui.photo）を受け付け、省いても受け付ける（R26・決定 156）', async () => {
    const { sdk, calls } = fakeSdk(() => reply(success));
    await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
    const tool = calls[0]?.options.mcpServers.ar.tools.find((t) => t.name === 'set_ar_config');
    const input = z.object(tool?.shape as Record<string, z.ZodTypeAny>);
    const withPhoto = (photo: unknown) => ({ ...config, ui: { ...config.ui, photo } });
    expect(input.safeParse(config).success).toBe(true);
    expect(input.safeParse(withPhoto('top')).success).toBe(true);
    expect(input.safeParse(withPhoto('none')).success).toBe(true);
    expect(input.safeParse(withPhoto('left')).success).toBe(false);
  });

  it('色で描く背景を置き換えたプロジェクトでは、その写しを受け取り、いまの背景を伝えて断る（scene-background.md の R4）', async () => {
    const scene = { ...config, background: { type: 'scene', scene: 'beach-day' } } as const;
    const painted = { ...config, background: { type: 'procedural', sky: { middle: '#000000' } } };
    const version = { version: 1, savedAt: '', label: '', config: scene };
    const accepts = async (versions: ProjectRecord['versions']) => {
      let text = '';
      const { sdk, calls } = fakeSdk(async function* (context) {
        text = (await context.callTool('set_ar_config', painted)).text;
        yield* reply(success);
      });
      const record = project({ config: scene, publishedVersion: 1, versions });
      await runClaudeCodeTurn(record, { kind: 'start' }, deps(sdk));
      const tool = calls[0]?.options.mcpServers.ar.tools.find((t) => t.name === 'set_ar_config');
      const input = z.object(tool?.shape as Record<string, z.ZodTypeAny>);
      expect(input.safeParse(scene).success).toBe(true);
      return { text, accepted: input.safeParse(painted) };
    };
    const old = await accepts([{ ...version, sceneReplaced: true }]);
    // 中身を落とさずに渡る
    expect(old.accepted).toMatchObject({ success: true, data: { background: painted.background } });
    expect(old.text).toContain(
      'いまの背景は {"type":"scene","scene":"beach-day"} に替わっています',
    );
    expect((await accepts([version])).accepted.success).toBe(false);
  });

  it('set_ar_config の道具の形は写真の文字（ui.photoCaption）を受け付ける', async () => {
    const { sdk, calls } = fakeSdk(() => reply(success));
    await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
    const tool = calls[0]?.options.mcpServers.ar.tools.find((t) => t.name === 'set_ar_config');
    const input = z.object(tool?.shape as Record<string, z.ZodTypeAny>);
    const withCaption = (photoCaption: unknown) => ({
      ...config,
      ui: { ...config.ui, photo: 'top', photoCaption },
    });
    expect(input.safeParse(withCaption('#春フェス')).success).toBe(true);
    expect(input.safeParse(withCaption('')).success).toBe(true);
    expect(input.safeParse(withCaption(1)).success).toBe(false);
  });

  it('set_ar_config の道具の形は写真の枠（ui.photoFrame）を受け付ける', async () => {
    const { sdk, calls } = fakeSdk(() => reply(success));
    await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
    const tool = calls[0]?.options.mcpServers.ar.tools.find((t) => t.name === 'set_ar_config');
    const input = z.object(tool?.shape as Record<string, z.ZodTypeAny>);
    const withFrame = (photoFrame: unknown) => ({
      ...config,
      ui: { ...config.ui, photo: 'top', photoFrame },
    });
    expect(input.safeParse(withFrame('gold')).success).toBe(true);
    expect(input.safeParse(withFrame('heart')).success).toBe(false);
  });

  it('ask_user の道具の形に、API の経路と同じ画像の用途・まとめた質問の項目ごとの説明を付ける', async () => {
    const { sdk, calls } = fakeSdk(() => reply(success));
    await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
    const askUser = calls[0]?.options.mcpServers.ar.tools.find((t) => t.name === 'ask_user');
    const questions = askUser?.shape.questions as z.ZodOptional<
      z.ZodArray<z.ZodObject<Record<string, z.ZodTypeAny>>>
    >;
    const schema = TOOLS[0]?.input_schema as unknown as {
      properties: {
        questions: {
          description: string;
          items: { properties: Record<string, { description: string }> };
        };
      };
    };
    expect(questions.description).toBe(schema.properties.questions.description);
    const purpose = schema as unknown as { properties: { purpose: { description: string } } };
    const shape = askUser?.shape as Record<string, z.ZodTypeAny>;
    expect(shape.purpose?.description).toBe(purpose.properties.purpose.description);
    const items = questions.unwrap().element.shape;
    for (const key of ['label', 'text', 'options', 'multiple', 'allowText']) {
      expect(items[key]?.description).toBe(
        schema.properties.questions.items.properties[key]?.description,
      );
    }
  });

  it('まとめた質問が出ているときの書き込み・添付は、そのまとめた質問への回答・答えずに進んだことになる', async () => {
    const bundle: Question = {
      id: 'q1',
      text: '土台を教えてください',
      options: [],
      multiple: false,
      allowText: false,
      image: false,
      parts: [
        { label: 'a', text: 'a？', options: [], multiple: false, allowText: true },
        { label: 'b', text: 'b？', options: [], multiple: false, allowText: true },
      ],
    };
    const bundled = {
      ...asked,
      pendingQuestion: bundle,
      timeline: [{ kind: 'question' as const, question: bundle, answer: null }],
    };
    const first = fakeSdk(() => reply(text('はい'), success));
    await runClaudeCodeTurn(bundled, { kind: 'text', text: '森で宝探し' }, deps(first.sdk));
    expect(first.calls[0]?.prompt).toBe('質問「土台を教えてください」への回答:\n森で宝探し');
    const second = fakeSdk(() => reply(text('はい'), success));
    const result = await runClaudeCodeTurn(
      bundled,
      {
        kind: 'upload',
        image: { file: 'image-2.jpg', width: 4096, height: 2048, bytes: 1 },
        questionId: null,
      },
      deps(second.sdk),
    );
    expect(
      second.calls[0]?.prompt.startsWith(
        '（ユーザーは質問「土台を教えてください」には答えず、次のメッセージを送りました）\n',
      ),
    ).toBe(true);
    expect(result.timeline[0]).toEqual({ kind: 'question', question: bundle, answer: null });
  });

  it('まとめた質問への回答は、前置きの後に質問ごとの行で送る', async () => {
    const bundle: Question = {
      id: 'q1',
      text: 'まず土台を教えてください',
      options: [],
      multiple: false,
      allowText: false,
      image: false,
      parts: [
        {
          label: '用途',
          text: '用途は？',
          options: [{ label: 'イベント', value: 'event' }],
          multiple: false,
          allowText: false,
        },
        { label: '機能', text: '機能は？', options: [], multiple: false, allowText: true },
      ],
    };
    const { sdk, calls } = fakeSdk(() => reply(text('いいですね'), success));
    const result = await runClaudeCodeTurn(
      {
        ...asked,
        pendingQuestion: bundle,
        timeline: [{ kind: 'question', question: bundle, answer: null }],
      },
      {
        kind: 'answer',
        questionId: 'q1',
        choices: [],
        text: '',
        parts: [
          { choices: ['event'], text: '' },
          { choices: [], text: '花火' },
        ],
      },
      deps(sdk),
    );
    expect(result.typedTexts).toEqual(['花火']);
    expect(calls[0]?.prompt).toBe(
      '質問「まず土台を教えてください」への回答:\n用途: イベント\n機能: 花火',
    );
    expect(result.timeline).toEqual([
      { kind: 'question', question: bundle, answer: '用途: イベント\n機能: 花火' },
      { kind: 'user', text: '用途: イベント\n機能: 花火' },
      { kind: 'assistant', text: 'いいですね' },
    ]);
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

  it('前の内容に戻した知らせを送る。質問が出ていれば答えなかったことも伝える', async () => {
    const { sdk, calls } = fakeSdk(() => reply(text('戻りました'), success));
    const before = { ...config, title: '星の森' };
    const result = await runClaudeCodeTurn(
      { ...asked, config, publishedVersion: 3 },
      { kind: 'restore', from: 1, before, config, version: 3 },
      deps(sdk),
    );
    expect(calls[0]?.prompt).toBe(
      `（ユーザーは質問「時間帯は？」には答えず、次のメッセージを送りました）\n${restoreMessage(1, before, config, 3)}`,
    );
    expect(result.timeline).toEqual([
      { kind: 'question', question, answer: null },
      { kind: 'user', text: 'バージョン 1 に戻しました' },
      { kind: 'assistant', text: '戻りました' },
    ]);
    expect(result.pendingQuestion).toBeNull();
  });

  it('戻した・編集した知らせが届かないまま、再送せずに次の発言を送ったら、いまの設定も伝える', async () => {
    const lost = {
      sessionId: 's1',
      config,
      publishedVersion: 3,
      needsRetry: true,
      retryPrompt: restoreMessage(1, null, config, 3),
    };
    const say = async (record: ProjectRecord, input: TurnInput) => {
      const { sdk, calls } = fakeSdk(() => reply(text('はい'), success));
      const result = await runClaudeCodeTurn(record, input, deps(sdk));
      return { result, prompt: calls[0]?.prompt };
    };
    const talk = { kind: 'text', text: '文字を大きく' } as const;
    const note = unheardEdit(lost.retryPrompt, config, 3);
    const first = await say(project(lost), talk);
    expect(first.prompt).toBe(`${note}\n\n文字を大きく`);
    // 届いた後は繰り返さない
    expect((await say(first.result, talk)).prompt).toBe('文字を大きく');
    // それも届かなければ、次の発言でも伝える
    const again = await say(project({ ...lost, retryPrompt: first.prompt as string }), talk);
    expect(again.prompt).toBe(first.prompt);
    // 再送と、設定を丸ごと伝える知らせには足さない
    expect((await say(project(lost), { kind: 'retry' })).prompt).toBe(lost.retryPrompt);
    const edit = { kind: 'edit', target: 'lp', before: config, config, version: 4 } as const;
    expect((await say(project(lost), edit)).prompt).toBe(editMessage('lp', config, config, 4));
    const restore = { kind: 'restore', from: 1, before: config, config, version: 4 } as const;
    expect((await say(project(lost), restore)).prompt).toBe(restoreMessage(1, config, config, 4));
    // 届かなかったのが普通の発言だけなら足さない
    const plain = project({ ...lost, retryPrompt: '森' });
    expect((await say(plain, talk)).prompt).toBe('文字を大きく');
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
      '質問「時間帯は？」への回答: 画像がアップロードされました（ファイル名 image-2.png、512×512）。この質問の用途に、file に "image-2.png" を指定して使ってください。押すと出る説明の写真なら、file ではなく info の photo に指定します。',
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

  it('360 度背景のカードからのアップロードは、横:縦が 2:1 かどうかも回答で送る', async () => {
    const card: Question = {
      ...question,
      options: [{ label: '画像を使わない', value: 'skip' }],
      allowText: false,
      image: true,
      purpose: 'background',
    };
    const cardAsked = {
      ...asked,
      pendingQuestion: card,
      timeline: [{ kind: 'question' as const, question: card, answer: null }],
    };
    const { sdk, calls } = fakeSdk(() => reply(text('背景にしました'), success));
    const image = { file: 'image-2.jpg', width: 4000, height: 3000, bytes: 6 * 1024 * 1024 };
    await runClaudeCodeTurn(cardAsked, { kind: 'upload', image, questionId: 'q1' }, deps(sdk));
    expect(calls[0]?.prompt).toBe(
      '質問「時間帯は？」への回答: 画像がアップロードされました（ファイル名 image-2.jpg、4000×3000）。横:縦が 2:1 ではないので、360 度背景にするとゆがみます。ゆがむことをユーザーに伝えて使うかを ask_user で確かめ、同意を得てから background の file に "image-2.jpg" を指定してください（同意の前は set_ar_config で使わない）。',
    );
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

  it('set_image_tracking_config で画像トラッキングの設定を確かめて書き出す', async () => {
    const results: { text: string; isError: boolean; stop: boolean }[] = [];
    const { arType: _, ...input } = itConfig;
    const { sdk } = fakeSdk(async function* ({ callTool }) {
      results.push(await callTool('set_image_tracking_config', input));
      results.push(await callTool('set_image_tracking_config', { ...input, parts: [] }));
      yield success;
    });
    const publish = vi.fn(async () => {});
    const result = await runClaudeCodeTurn(
      project({
        sessionId: 's1',
        uploads: [
          { file: 'image-1.jpg', width: 1200, height: 1600, bytes: 1, target: { features: 900 } },
        ],
        media: [{ file: 'video-1.mp4', kind: 'video', bytes: 1, seconds: 30 }],
      }),
      { kind: 'text', text: 'リンクは https://example.com/product' },
      deps(sdk, { publish }),
    );
    expect(publish).toHaveBeenCalledWith(itConfig);
    expect(publish).toHaveBeenCalledTimes(1);
    expect(results[0]).toEqual({
      text: '書き出しました（バージョン 1）。ユーザーの画面のプレビューが更新されました。',
      isError: false,
      stop: false,
    });
    expect(results[1]?.isError).toBe(true);
    expect(results[1]?.text).toMatch(/^設定に誤りがあります:\nparts/);
    expect(result).toMatchObject({
      config: itConfig,
      title: '新商品のポスター',
      publishedVersion: 1,
    });
  });

  it('動画・声のカードからのアップロードは、その質問への回答として送る', async () => {
    const card: Question = {
      ...question,
      options: [{ label: '声を使わない', value: 'skip' }],
      allowText: false,
      image: true,
      purpose: 'audio',
    };
    const cardAsked = {
      ...asked,
      pendingQuestion: card,
      timeline: [{ kind: 'question' as const, question: card, answer: null }],
    };
    const { sdk, calls } = fakeSdk(() => reply(text('声にしました'), success));
    const media = { file: 'audio-1.mp3', kind: 'audio', bytes: 1000, seconds: 5.2 } as const;
    const result = await runClaudeCodeTurn(
      cardAsked,
      { kind: 'media', media, questionId: 'q1' },
      deps(sdk),
    );
    expect(calls[0]?.prompt).toBe(
      '質問「時間帯は？」への回答: 声がアップロードされました（ファイル名 audio-1.mp3、5 秒）。この質問の用途に、キャラクターの voice に "audio-1.mp3" を指定して使ってください。',
    );
    expect(result.timeline).toEqual([
      { kind: 'question', question: card, answer: '声をアップロードしました（5 秒）' },
      { kind: 'user', text: '声をアップロードしました（5 秒）' },
      { kind: 'assistant', text: '声にしました' },
    ]);
    await expect(
      runClaudeCodeTurn(asked, { kind: 'media', media, questionId: 'q1' }, deps(sdk)),
    ).rejects.toThrow(new TurnInputError('この質問にはもう答えられません'));
  });

  it('プリセットと周囲の演出を受け付け、省いたときは前の値を引き継ぐ（決定 121）', async () => {
    const snow = { type: 'snow' as const, colors: ['#FFFFFF'], amount: 'few' as const };
    const results: { text: string; isError: boolean }[] = [];
    const { sdk } = fakeSdk(async function* ({ callTool }) {
      results.push(
        await callTool('set_ar_config', {
          ...config,
          preset: 'seasonal',
          features: { ...config.features, ambient: snow },
        }),
      );
      results.push(await callTool('set_ar_config', { ...config, title: '冬まつり' }));
      results.push(await callTool('set_ar_config', { ...config, preset: 'portal' }));
      yield success;
    });
    const publish = vi.fn(async () => {});
    const result = await runClaudeCodeTurn(
      project({
        sessionId: 's1',
        uploads: [{ file: 'image-1.jpg', width: 2, height: 1, bytes: 1 }],
      }),
      { kind: 'text', text: '作って' },
      deps(sdk, { publish }),
    );
    const expected = {
      ...config,
      title: '冬まつり',
      preset: 'seasonal',
      features: { ...config.features, ambient: snow },
    };
    expect(publish).toHaveBeenLastCalledWith(expected);
    expect(result.config).toEqual(expected);
    expect(results.map((r) => r.isError)).toEqual([false, false, true]);
    // 引き継いだことを Claude に伝える
    expect(results[1]?.text).toBe(
      '書き出しました（バージョン 2）。ユーザーの画面のプレビューが更新されました。preset（seasonal）と features.ambient（snow）は書かれていなかったので、前の値を残しました。周囲の演出を消すときは features.ambient に { "type": "none" } を書いてください。',
    );
    expect(results[2]?.text).toMatch(/^設定に誤りがあります:\npreset: /);
  });

  it('書き出した回は、その回の最後の発言にだけ印を付ける', async () => {
    const { sdk } = fakeSdk(async function* ({ callTool }) {
      yield text('作ります');
      await callTool('set_ar_config', config);
      yield text('できました');
      yield success;
    });
    const before = project({ sessionId: 's1', timeline: [{ kind: 'assistant', text: '前の回' }] });
    const result = await runClaudeCodeTurn(before, { kind: 'text', text: '作って' }, deps(sdk));
    expect(result.timeline).toEqual([
      { kind: 'assistant', text: '前の回' },
      { kind: 'user', text: '作って' },
      { kind: 'assistant', text: '作ります' },
      { kind: 'assistant', text: 'できました', published: true },
    ]);
  });

  it('書き出し直した回は、変わった所を残す。前の回が失敗していたら残さない', async () => {
    const turn = async (needsRetry: boolean) => {
      const { sdk } = fakeSdk(async function* ({ callTool }) {
        await callTool('set_ar_config', { ...config, title: '別' });
        yield text('できました');
        yield success;
      });
      const before = project({ sessionId: 's1', config, publishedVersion: 1, needsRetry });
      const result = await runClaudeCodeTurn(before, { kind: 'text', text: '変えて' }, deps(sdk));
      return result.timeline.at(-1);
    };
    const reply = { kind: 'assistant', text: 'できました', published: true };
    expect(await turn(false)).toStrictEqual({ ...reply, changes: ['タイトル'] });
    expect(await turn(true)).toStrictEqual(reply);
  });

  it('書き出した後に断られた次の回は、変わった所を残さない', async () => {
    const { sdk } = fakeSdk(async function* ({ callTool }) {
      await callTool('set_ar_config', { ...config, title: '別' });
      yield text('できました');
      yield success;
    });
    const refused = project({
      sessionId: 's1',
      config: { ...config, title: '別' },
      publishedVersion: 2,
      timeline: [{ kind: 'error', text: MESSAGES.refusal }],
    });
    const result = await runClaudeCodeTurn(refused, { kind: 'text', text: 'もう一度' }, deps(sdk));
    expect(result.timeline.at(-1)).toStrictEqual({
      kind: 'assistant',
      text: 'できました',
      published: true,
    });
  });

  it('書き出した後に質問を出して止めた回は、質問に印を付ける', async () => {
    const { sdk } = fakeSdk(async function* ({ callTool }) {
      await callTool('set_ar_config', config);
      yield text('できました');
      await callTool('ask_user', question);
      yield success;
    });
    const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
    expect(result.timeline).toEqual([
      { kind: 'assistant', text: 'できました' },
      {
        kind: 'question',
        question: result.pendingQuestion,
        answer: null,
        published: true,
      },
    ]);
  });

  it('書き出した後に断られた・時間を過ぎた・設定の誤りが上限を超えた回は印を付けない', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const refused = fakeSdk(async function* ({ callTool }) {
      yield text('作ります');
      await callTool('set_ar_config', config);
      yield {
        type: 'assistant',
        session_id: 's1',
        message: {
          id: 'msg2',
          usage: { input_tokens: 0, output_tokens: 0 },
          content: [{ type: 'text', text: 'やめます' }],
          stop_reason: 'refusal',
        },
      };
      yield success;
    });
    const timedOut = fakeSdk(async function* ({ callTool, options }) {
      yield text('作ります');
      await callTool('set_ar_config', config);
      const signal = options.abortController.signal;
      await new Promise((resolve) => signal.addEventListener('abort', resolve));
      yield text('途中まで');
      yield success;
    });
    const gaveUp = fakeSdk(async function* ({ callTool }) {
      yield text('作ります');
      await callTool('set_ar_config', config);
      for (let i = 0; i < 5; i++) {
        await callTool('set_ar_config', { layout: { type: 'ring', distance: 0 } });
      }
      yield text('直しました');
      yield success;
    });
    for (const { sdk } of [refused, timedOut, gaveUp]) {
      const result = await runClaudeCodeTurn(
        project(),
        { kind: 'start' },
        deps(sdk, { turnTimeoutMs: 30 }),
      );
      expect(result.publishedVersion).toBe(1);
      expect(result.timeline.some((item) => 'published' in item)).toBe(false);
    }
  });

  it('手で編集した回は、AI が書き出し直したときだけ印を付ける', async () => {
    const edit = { kind: 'edit', target: 'scene', before: config, config, version: 1 } as const;
    const plain = fakeSdk(() => reply(init, text('受け取りました'), success));
    const handOnly = await runClaudeCodeTurn(
      project({ config, publishedVersion: 1 }),
      edit,
      deps(plain.sdk),
    );
    expect(handOnly.timeline.at(-1)).toEqual({ kind: 'assistant', text: '受け取りました' });
    const republished = fakeSdk(async function* ({ callTool }) {
      await callTool('set_ar_config', config);
      yield text('色を整えました');
      yield success;
    });
    const byAi = await runClaudeCodeTurn(
      project({ config, publishedVersion: 1 }),
      edit,
      deps(republished.sdk),
    );
    expect(byAi.publishedVersion).toBe(2);
    expect(byAi.timeline.at(-1)).toEqual({
      kind: 'assistant',
      text: '色を整えました',
      published: true,
      changes: [],
    });
  });

  it('書き出さなかった回・書き出し済みで始まった回（手の編集）・失敗した回は印を付けない', async () => {
    const plain = fakeSdk(() => reply(init, text('了解'), success));
    const edited = await runClaudeCodeTurn(
      project({ publishedVersion: 2 }),
      { kind: 'start' },
      deps(plain.sdk),
    );
    expect(edited.timeline).toEqual([{ kind: 'assistant', text: '了解' }]);
    const broken = fakeSdk(async function* ({ callTool }) {
      yield text('作ります');
      await callTool('set_ar_config', config);
      yield { ...success, subtype: 'error_during_execution' };
    });
    const failed = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(broken.sdk));
    expect(failed.publishedVersion).toBe(1);
    expect(failed.timeline).toEqual([
      { kind: 'assistant', text: '作ります' },
      { kind: 'error', text: MESSAGES.failed },
    ]);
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
      for (let i = 0; i < 4; i++)
        await callTool('set_ar_config', { layout: { type: 'ring', distance: 0 } });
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

  describe('残りはお任せで仕上げる（chat-leave-rest.md）', () => {
    const finish: TurnInput = {
      kind: 'answer',
      questionId: 'q1',
      choices: [],
      text: '',
      finish: true,
    };
    const ask = { text: 'これでよいですか？', options: [], multiple: false, allowText: true };
    const published = { ...asked, config, publishedVersion: 1 };

    it('指示を添えて送り、質問は断って、書き出しと文で終わる（R3〜R5）', async () => {
      const replies: object[] = [];
      const prompts: string[] = [];
      const { sdk } = fakeSdk(async function* ({ prompt, callTool }) {
        prompts.push(prompt);
        await callTool('set_ar_config', { ...config, title: '朝の森' });
        replies.push(await callTool('ask_user', ask));
        yield* reply(init, text('仕上げました'), success);
      });
      const result = await runClaudeCodeTurn(published, finish, deps(sdk));
      expect(prompts).toEqual([`質問「時間帯は？」への回答: ${FINISH_TEXT}${FINISH_NOTE}`]);
      expect(replies).toEqual([{ text: NO_MORE_QUESTIONS, isError: true, stop: false }]);
      expect(result.publishedVersion).toBe(2);
      expect(result.config?.title).toBe('朝の森');
      expect(result.pendingQuestion).toBeNull();
      expect(result.timeline).toMatchObject([
        { kind: 'question', answer: FINISH_TEXT },
        { kind: 'user', text: FINISH_TEXT },
        { kind: 'assistant', text: '仕上げました' },
      ]);
    });

    it.each([
      ['何も言わずに', []],
      ['英語だけで', [text('Done.')]],
    ])('質問を断られた後に%s終わったら、締めの文で終える（決定 8）', async (_name, last) => {
      const { sdk } = fakeSdk(async function* ({ callTool }) {
        yield* reply(init, text('最後に確認です'));
        await callTool('set_ar_config', config);
        await callTool('ask_user', ask);
        yield* reply(...last, success);
      });
      const result = await runClaudeCodeTurn(published, finish, deps(sdk));
      expect(result.needsRetry).toBe(false);
      expect(result.timeline.at(-1)).toMatchObject({
        kind: 'assistant',
        text: '残りの質問はここまでにしました。変えたいところがあれば、いつでも教えてください。',
      });
    });

    const broken = { ...config, layout: { type: 'ring', distance: 0 } };
    it.each([
      // 形の合わない書き出しは、本物の SDK ではツールの処理に届かず、書き出していない回と同じになる
      ['何も書き出さないまま', []],
      ['書き出しに失敗したまま', [broken]],
      ['書き出した後の直しに失敗したまま', [config, broken]],
    ])(
      '%s、断られた後に何も言わずに終わったら、再送できるようにする（決定 8）',
      async (_name, writes) => {
        const { sdk } = fakeSdk(async function* ({ callTool }) {
          yield* reply(init, text('作ります'));
          for (const input of writes) await callTool('set_ar_config', input);
          await callTool('ask_user', ask);
          yield success;
        });
        const result = await runClaudeCodeTurn(published, finish, deps(sdk));
        expect(result.needsRetry).toBe(true);
        expect(result.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.failed });
      },
    );

    it('失敗して再送しても質問は断り、次に送った後の質問は出す（R5）', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const broken = fakeSdk(async function* () {
        yield init;
        throw new Error('spawn failed');
      });
      const failed = await runClaudeCodeTurn(published, finish, deps(broken.sdk));
      expect(failed.needsRetry).toBe(true);
      const { sdk } = fakeSdk(async function* ({ callTool }) {
        await callTool('ask_user', ask);
        yield* reply(init, text('できました'), success);
      });
      const retried = await runClaudeCodeTurn(failed, { kind: 'retry' }, deps(sdk));
      expect(retried.pendingQuestion).toBeNull();
      const result = await runClaudeCodeTurn(retried, { kind: 'text', text: '色は？' }, deps(sdk));
      expect(result.pendingQuestion?.text).toBe('これでよいですか？');
    });

    it('書き出す前なら形の誤りで断る（R6）', async () => {
      const { sdk } = fakeSdk(async function* () {
        yield* reply();
      });
      await expect(runClaudeCodeTurn(asked, finish, deps(sdk))).rejects.toThrow(
        '回答の形が正しくありません',
      );
    });
  });

  it('カウントダウンの日時を決めた返答の質問は出さず、確かめた次の返答の質問は出す（lp-countdown.md の R8）', async () => {
    const countdown = {
      type: 'countdown',
      label: '開催まで',
      at: '2026-12-31T18:00',
      done: '開催中',
    };
    const dated = { ...config, lp: { ...config.lp, blocks: [...config.lp.blocks, countdown] } };
    const ask = { text: 'これでよいですか？', options: [], multiple: false, allowText: true };
    const none = apiUsage(0, 0, 0, 0);
    const replies: { text: string; isError: boolean; stop: boolean }[] = [];
    const { sdk } = fakeSdk(async function* ({ callTool }) {
      yield init;
      yield block('msg-1', none);
      await callTool('set_ar_config', dated);
      replies.push(await callTool('ask_user', ask));
      yield block('msg-2', none);
      replies.push(await callTool('ask_user', ask));
      yield success;
    });
    const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
    expect(replies[0]).toEqual({ text: READ_COUNTDOWN_FIRST, isError: true, stop: false });
    expect(replies[1]).toMatchObject({ isError: false, stop: true });
    expect(result.timeline.filter((item) => item.kind === 'question')).toHaveLength(1);
  });

  it('書き出しに失敗した返答の質問は出さず、直した返答・結果を読んだ次の返答の質問は出す（lp-step-icons.md の R8）', async () => {
    const broken = { ...config, layout: { type: 'ring', distance: 0 } };
    const ask = { text: 'これでよいですか？', options: [], multiple: false, allowText: true };
    const none = apiUsage(0, 0, 0, 0);
    for (const fixed of [true, false]) {
      const replies: { text: string; isError: boolean; stop: boolean }[] = [];
      const { sdk } = fakeSdk(async function* ({ callTool }) {
        yield block('msg-1', none);
        await callTool('set_ar_config', broken);
        replies.push(await callTool('ask_user', ask));
        if (fixed) await callTool('set_ar_config', config);
        else yield block('msg-2', none);
        replies.push(await callTool('ask_user', ask));
        yield success;
      });
      const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
      expect(replies[0]).toEqual({ text: READ_FAILURE_FIRST, isError: true, stop: false });
      expect(replies[1]).toMatchObject({ isError: false, stop: true });
      expect(result.timeline.filter((item) => item.kind === 'question')).toHaveLength(1);
    }
  });

  it('書き出しの失敗で質問を断った後、直さず何も書かずに終わったら失敗にし、文があれば終える（lp-step-icons.md の R8）', async () => {
    const broken = { ...config, layout: { type: 'ring', distance: 0 } };
    const ask = { text: 'これでよいですか？', options: [], multiple: false, allowText: true };
    const none = apiUsage(0, 0, 0, 0);
    for (const [told, again] of [
      [true, false],
      [false, false],
      [false, true],
    ]) {
      const { sdk } = fakeSdk(async function* ({ callTool }) {
        yield block('msg-1', none, [{ type: 'text', text: '赤に変えました' }]);
        await callTool('set_ar_config', broken);
        yield block('msg-1', none, [{ type: 'text', text: 'これで完成です' }]);
        await callTool('ask_user', ask);
        if (told) yield block('msg-2', none, [{ type: 'text', text: '変えられませんでした' }]);
        if (again) {
          yield block('msg-2', none, [{ type: 'text', text: '直します' }]);
          await callTool('set_ar_config', broken);
        }
        yield success;
      });
      const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
      expect(result.needsRetry).toBe(!told);
      expect(result.timeline.at(-1)).toMatchObject(
        told
          ? { kind: 'assistant', text: '変えられませんでした' }
          : { kind: 'error', text: MESSAGES.failed },
      );
    }
  });

  describe('読みにくい LP の色を書き出したとき（chat-lp-readable.md の R9）', () => {
    const background = { type: 'solid', color: '#FFFFFF' } as const;
    const pale = { ...config, lp: { ...config.lp, background, textColor: '#FFE45C' } };
    const ask = { text: 'これでよいですか？', options: [], multiple: false, allowText: true };
    const none = apiUsage(0, 0, 0, 0);

    it('同じ返答の質問は出さず、結果を読んだ次の返答の質問は出す', async () => {
      const replies: { text: string; isError: boolean; stop: boolean }[] = [];
      const { sdk } = fakeSdk(async function* ({ callTool }) {
        yield init;
        yield block('msg-1', none);
        yield block('msg-1', none);
        await callTool('set_ar_config', pale);
        replies.push(await callTool('ask_user', ask));
        yield block('msg-2', none);
        replies.push(await callTool('ask_user', ask));
        yield success;
      });
      const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
      expect(replies[0]).toEqual({ text: READ_COLOR_FIRST, isError: true, stop: false });
      expect(replies[1]).toMatchObject({ isError: false, stop: true });
      expect(result.timeline.filter((item) => item.kind === 'question')).toHaveLength(1);
    });

    it.each([
      ['色を変えずに題名だけを変えた', { ...pale, title: '朝の森' }],
      ['2 回目が誤りで失敗した', { ...pale, layout: { type: 'ring', distance: 0 } }],
    ])('同じ返答の 2 回目の書き出しで、%s なら質問を出さない', async (_name, second) => {
      const { sdk } = fakeSdk(async function* ({ callTool }) {
        yield block('msg-1', none, [{ type: 'text', text: '作ります' }]);
        await callTool('set_ar_config', pale);
        await callTool('set_ar_config', second);
        await callTool('ask_user', ask);
        yield success;
      });
      const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
      expect(result.pendingQuestion).toBeNull();
    });

    it('前の回から読みにくいままの色なら、題名だけの書き出しの後の質問を出す', async () => {
      const { sdk } = fakeSdk(async function* ({ callTool }) {
        yield block('msg-1', none);
        await callTool('set_ar_config', { ...pale, title: '朝の森' });
        await callTool('ask_user', ask);
        yield success;
      });
      const before = project({ config: pale, publishedVersion: 1, sessionId: 's1' });
      const result = await runClaudeCodeTurn(before, { kind: 'text', text: '題名' }, deps(sdk));
      expect(result.pendingQuestion?.text).toBe('これでよいですか？');
    });

    it('同じ返答の中で読める色に書き出し直していれば、質問を出す', async () => {
      const { sdk } = fakeSdk(async function* ({ callTool }) {
        yield block('msg-1', none);
        await callTool('set_ar_config', pale);
        await callTool('set_ar_config', config);
        await callTool('ask_user', ask);
        yield success;
      });
      const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
      expect(result.pendingQuestion?.text).toBe('これでよいですか？');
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

  describe('質問が届いた後の失敗（chat-question-after-failure.md）', () => {
    const aborted = (options: { abortController: AbortController }) =>
      new Promise((resolve) => options.abortController.signal.addEventListener('abort', resolve));
    const fail = { layout: { type: 'ring', distance: 0 } };

    it.each([
      ['例外を投げて終わる', true],
      ['例外を投げずに終わる', false],
    ])('質問の後に時間切れになっても、質問に答えられる（%s。R1）', async (_name, throws) => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const { sdk } = fakeSdk(async function* ({ callTool, options }) {
        await callTool('set_ar_config', config);
        yield text('できました');
        await callTool('ask_user', question);
        await aborted(options);
        if (throws) throw new Error('aborted');
        yield success;
      });
      const result = await runClaudeCodeTurn(
        project(),
        { kind: 'start' },
        deps(sdk, { turnTimeoutMs: 10 }),
      );
      expect(result.needsRetry).toBe(false);
      expect(result.pendingQuestion).toMatchObject({ text: question.text });
      expect(result.timeline).toEqual([
        { kind: 'assistant', text: 'できました' },
        { kind: 'question', question: result.pendingQuestion, answer: null, published: true },
      ]);

      const next = fakeSdk(() => reply(text('はい'), success));
      const answered = await runClaudeCodeTurn(
        result,
        { kind: 'text', text: '森' },
        deps(next.sdk),
      );
      expect(next.calls[0]?.prompt).toBe(`質問「${question.text}」への回答: 森`);
      expect(answered.pendingQuestion).toBeNull();
    });

    it('質問の後に別の例外で終わっても質問に答えられ、例外はログに残す（R1）', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      const cause = new Error('spawn failed');
      const { sdk } = fakeSdk(async function* ({ callTool }) {
        await callTool('ask_user', question);
        yield* [];
        throw cause;
      });
      const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
      expect(result.needsRetry).toBe(false);
      expect(result.timeline).toEqual([
        { kind: 'question', question: result.pendingQuestion, answer: null },
      ]);
      expect(log).toHaveBeenCalledWith(cause);
    });

    it.each([
      ['例外を投げて終わる', true],
      ['例外を投げずに終わる', false],
    ])('設定の誤りの上限で打ち切っても、質問に答えられる（%s。R2）', async (_name, throws) => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const { sdk } = fakeSdk(async function* ({ callTool }) {
        yield text('作ります');
        await callTool('ask_user', question);
        for (let i = 0; i < 5; i++) await callTool('set_ar_config', fail);
        if (throws) throw new Error('aborted');
        yield success;
      });
      const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
      expect(result.needsRetry).toBe(false);
      expect(result.timeline).toEqual([
        { kind: 'assistant', text: '作ります' },
        { kind: 'question', question: result.pendingQuestion, answer: null },
      ]);
    });

    it.each([
      ['例外を投げて終わる', true],
      ['例外を投げずに終わる', false],
    ])(
      '質問を出した返答が断られたら、断られた文を出し、質問は残す（%s。R3）',
      async (_name, throws) => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const { sdk } = fakeSdk(async function* ({ callTool }) {
          await callTool('ask_user', question);
          yield {
            type: 'assistant',
            session_id: 's1',
            message: {
              id: 'msg',
              usage: { input_tokens: 0, output_tokens: 0 },
              content: [],
              stop_reason: 'refusal',
            },
          };
          if (throws) throw new Error('aborted');
          yield success;
        });
        const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
        expect(result.needsRetry).toBe(false);
        expect(result.timeline).toEqual([
          { kind: 'question', question: result.pendingQuestion, answer: null },
          { kind: 'error', text: MESSAGES.refusal },
        ]);
      },
    );

    const refusal = {
      type: 'assistant',
      session_id: 's1',
      message: {
        id: 'msg',
        usage: { input_tokens: 0, output_tokens: 0 },
        content: [],
        stop_reason: 'refusal',
      },
    };

    it('質問の後に断られ、時間切れや設定の誤りの上限が重なっても、再送は出さない（R3）', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const late = fakeSdk(async function* ({ callTool, options }) {
        await callTool('ask_user', question);
        yield refusal;
        await aborted(options);
        throw new Error('aborted');
      });
      const tooMany = fakeSdk(async function* ({ callTool }) {
        await callTool('ask_user', question);
        yield refusal;
        for (let i = 0; i < 5; i++) await callTool('set_ar_config', fail);
        yield success;
      });
      for (const { sdk } of [late, tooMany]) {
        const result = await runClaudeCodeTurn(
          project(),
          { kind: 'start' },
          deps(sdk, { turnTimeoutMs: 10 }),
        );
        expect(result.needsRetry).toBe(false);
        expect(result.timeline).toEqual([
          { kind: 'question', question: result.pendingQuestion, answer: null },
          { kind: 'error', text: MESSAGES.refusal },
        ]);
      }
    });

    it('質問を出す前に断られ、例外や時間切れが重なっても、断られた文だけを出す（R3）', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const thrown = fakeSdk(async function* () {
        yield refusal;
        throw new Error('Claude Code returned an error result');
      });
      const late = fakeSdk(async function* ({ options }) {
        yield refusal;
        await aborted(options);
      });
      const errorFrame = fakeSdk(async function* () {
        yield { ...refusal, error: 'invalid_request' };
        throw new Error('Claude Code returned an error result');
      });
      const notice = fakeSdk(async function* () {
        yield { type: 'system', subtype: 'model_refusal_no_fallback', session_id: 's1' };
        throw new Error('Claude Code returned an error result');
      });
      for (const { sdk } of [thrown, late, errorFrame, notice]) {
        const result = await runClaudeCodeTurn(
          project(),
          { kind: 'start' },
          deps(sdk, { turnTimeoutMs: 10 }),
        );
        expect(result.needsRetry).toBe(false);
        expect(result.timeline).toEqual([{ kind: 'error', text: MESSAGES.refusal }]);
      }
    });

    it('質問の後にログインの誤りの返答が届いても、質問に答えられる（R1）', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const { sdk } = fakeSdk(async function* ({ callTool }) {
        await callTool('ask_user', question);
        yield {
          ...refusal,
          error: 'authentication_failed',
          message: { ...refusal.message, stop_reason: null },
        };
        yield success;
      });
      const result = await runClaudeCodeTurn(project(), { kind: 'start' }, deps(sdk));
      expect(result.needsRetry).toBe(false);
      expect(result.timeline).toEqual([
        { kind: 'question', question: result.pendingQuestion, answer: null },
      ]);
    });

    it('書き出し直して質問した後に時間切れになっても、変わった所が付き、選択肢で答えられる（R1）', async () => {
      const { sdk } = fakeSdk(async function* ({ callTool, options }) {
        await callTool('set_ar_config', { ...config, title: '新しい題名' });
        await callTool('ask_user', question);
        await aborted(options);
        yield success;
      });
      const result = await runClaudeCodeTurn(
        project({ config, publishedVersion: 1 }),
        { kind: 'text', text: '題名を変えて' },
        deps(sdk, { turnTimeoutMs: 10 }),
      );
      expect(result.timeline.at(-1)).toEqual({
        kind: 'question',
        question: result.pendingQuestion,
        answer: null,
        published: true,
        changes: ['タイトル'],
      });

      const [option] = question.options;
      for (const record of [result, { ...asked, needsRetry: true, retryPrompt: '森' }]) {
        const { sdk: next, calls } = fakeSdk(() => reply(text('はい'), success));
        const answered = await runClaudeCodeTurn(
          record,
          {
            kind: 'answer',
            questionId: record.pendingQuestion?.id as string,
            choices: [option?.value as string],
            text: '',
          },
          deps(next),
        );
        expect(calls[0]?.prompt).toBe(`質問「${question.text}」への回答: ${option?.label}`);
        expect(answered.needsRetry).toBe(false);
        expect(answered.pendingQuestion).toBeNull();
      }
    });

    it('前の版で質問と再送が両方残っていたら、再送で古い質問を答えの無いまま閉じ、Claude に伝える（R4）', async () => {
      const stuck = { ...asked, needsRetry: true, retryPrompt: '森' };
      const { sdk, calls } = fakeSdk(async function* ({ callTool }) {
        await callTool('ask_user', { ...question, text: '新しい質問' });
        yield success;
      });
      const result = await runClaudeCodeTurn(stuck, { kind: 'retry' }, deps(sdk));
      expect(calls[0]?.prompt).toBe(
        `（ユーザーは質問「${question.text}」には答えず、次のメッセージを送りました）\n森`,
      );
      expect(result.pendingQuestion).toMatchObject({ text: '新しい質問' });
      expect(result.timeline).toEqual([
        { kind: 'question', question, answer: null },
        { kind: 'question', question: result.pendingQuestion, answer: null },
      ]);

      const quiet = fakeSdk(() => reply(text('はい'), success));
      const closed = await runClaudeCodeTurn(stuck, { kind: 'retry' }, deps(quiet.sdk));
      expect(closed.pendingQuestion).toBeNull();

      const answered = await runClaudeCodeTurn(
        stuck,
        { kind: 'text', text: '海' },
        deps(fakeSdk(() => reply(text('はい'), success)).sdk),
      );
      expect(answered.needsRetry).toBe(false);
      expect(answered.timeline[0]).toEqual({ kind: 'question', question, answer: '海' });
    });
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
