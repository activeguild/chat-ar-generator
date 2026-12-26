import { AuthenticationError, CredentialsError, InternalServerError } from '@anthropic-ai/sdk';
import type {
  BetaContentBlock,
  BetaMessage,
  MessageCreateParamsNonStreaming as BetaMessageCreateParamsNonStreaming,
} from '@anthropic-ai/sdk/resources/beta';
import { describe, expect, it, vi } from 'vitest';
import { itConfig } from '../../../test/imageTrackingConfig';
import type { Ar360Config } from '../ar360/config';
import { exampleConfig } from '../ar360/examples';
import { LOOK_EDIT_RULE } from '../ar360/lpThemes';
import { imageExample } from '../imageTracking/examples';
import type { ProjectRecord } from '../projects/store';
import type { Question } from '../projects/types';
import { EMPTY_USAGE } from '../projects/usage';
import {
  type AgentDeps,
  MESSAGES,
  MODEL,
  mediaAnswer,
  mediaBubble,
  runTurn,
  TURN_TIMEOUT_MS,
  type TurnInput,
  TurnInputError,
  UNANSWERED,
  UNMADE_NOTE,
  uploadAnswer,
  uploadMessage,
  WITHDRAWN,
} from './agent';
import { HIDDEN_REPLY } from './assistantText';
import { editMessage, restoreMessage } from './edit';
import {
  FINISH_NOTE,
  FINISH_TEXT,
  NO_MORE_QUESTIONS,
  NO_QUESTIONS_FOR_IDEA,
  ONLY_QUESTIONS_FOR_IDEA,
} from './finish';
import { LEGACY_START_MESSAGES, START_MESSAGE, SYSTEM_PROMPT } from './prompt';
import { READ_COLOR_FIRST, READ_COUNTDOWN_FIRST, READ_FAILURE_FIRST } from './readFirst';
import { exampleBubble, exampleMessage, IDEA_START, ideaBubble } from './start';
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
    uploads: [{ file: 'image-1.jpg', width: 4096, height: 2048, bytes: 1_000_000 }],
    media: [],
    typedTexts: [],
    versions: [],
    backend: 'api',
    usage: EMPTY_USAGE,
    sessionId: null,
    retryPrompt: null,
    sendStart: null,
    ...overrides,
  };
}

const usageOf = (input: number, cacheRead: number, cacheWrite: number, output: number) =>
  ({
    input_tokens: input,
    output_tokens: output,
    cache_read_input_tokens: cacheRead,
    cache_creation_input_tokens: cacheWrite,
    cache_creation: { ephemeral_5m_input_tokens: cacheWrite, ephemeral_1h_input_tokens: 0 },
  }) as BetaMessage['usage'];

function message(
  content: BetaContentBlock[],
  stop_reason: BetaMessage['stop_reason'] = 'end_turn',
  usage = usageOf(10, 20, 30, 40),
): BetaMessage {
  return {
    id: 'msg',
    type: 'message',
    role: 'assistant',
    model: MODEL,
    content,
    stop_reason,
    usage,
  } as BetaMessage;
}

const text = (t: string) => ({ type: 'text', text: t, citations: null }) as BetaContentBlock;
const tool = (id: string, name: string, input: unknown) =>
  ({ type: 'tool_use', id, name, input }) as BetaContentBlock;
const thinking = { type: 'thinking', thinking: '考え中', signature: 'sig' } as BetaContentBlock;

const ask = (id: string) =>
  tool(id, 'ask_user', {
    text: '時間帯は？',
    options: [
      { label: '夜', value: 'night' },
      { label: '朝', value: 'morning' },
    ],
    multiple: false,
    allowText: true,
  });

function deps(responses: (BetaMessage | Error)[], publish = vi.fn(async () => {})) {
  const calls: BetaMessageCreateParamsNonStreaming[] = [];
  const createMessage = vi.fn(
    async (params: BetaMessageCreateParamsNonStreaming, _signal?: AbortSignal) => {
      calls.push(structuredClone(params));
      const next = responses.shift();
      if (next === undefined) throw new Error('no more responses');
      if (next instanceof Error) throw next;
      return next;
    },
  );
  return { deps: { createMessage, publish } satisfies AgentDeps, calls, publish };
}

const questionedProject = () =>
  project({
    history: [
      { role: 'user', content: [{ type: 'text', text: START_MESSAGE }] },
      { role: 'assistant', content: [ask('toolu_q') as never] },
    ],
    pendingToolUseId: 'toolu_q',
    pendingToolResults: [{ type: 'tool_result', tool_use_id: 'toolu_other', content: 'ok' }],
    pendingQuestion: {
      id: 'toolu_q',
      text: '時間帯は？',
      options: [
        { label: '夜', value: 'night' },
        { label: '朝', value: 'morning' },
      ],
      multiple: false,
      allowText: true,
      image: false,
    },
    timeline: [
      {
        kind: 'question',
        question: {
          id: 'toolu_q',
          text: '時間帯は？',
          options: [
            { label: '夜', value: 'night' },
            { label: '朝', value: 'morning' },
          ],
          multiple: false,
          allowText: true,
          image: false,
        },
        answer: null,
      },
    ],
  });

describe('runTurn', () => {
  it('開始すると最初の依頼を送り、質問を保留して返答を終える', async () => {
    const { deps: d, calls } = deps([
      message([thinking, text(' こんにちは '), ask('toolu_1')], 'tool_use'),
    ]);
    const original = project();
    const result = await runTurn(original, { kind: 'start' }, d);

    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      system: SYSTEM_PROMPT,
      tools: TOOLS,
      messages: [{ role: 'user', content: [{ type: 'text', text: START_MESSAGE }] }],
      thinking: { type: 'adaptive' },
      output_config: { effort: 'medium' },
      cache_control: { type: 'ephemeral' },
    });
    expect(result.history).toEqual([
      { role: 'user', content: [{ type: 'text', text: START_MESSAGE }] },
      { role: 'assistant', content: [thinking, text(' こんにちは '), ask('toolu_1')] },
    ]);
    const question = {
      id: 'toolu_1',
      text: '時間帯は？',
      options: [
        { label: '夜', value: 'night' },
        { label: '朝', value: 'morning' },
      ],
      multiple: false,
      allowText: true,
      image: false,
    };
    expect(result.pendingQuestion).toEqual(question);
    expect(result.pendingToolUseId).toBe('toolu_1');
    expect(result.pendingToolResults).toEqual([]);
    expect(result.timeline).toEqual([
      { kind: 'assistant', text: 'こんにちは' },
      { kind: 'question', question, answer: null },
    ]);
    expect(result.needsRetry).toBe(false);
    expect(original.history).toEqual([]);
  });

  it.each([
    ['360 度', exampleConfig('starHunt')],
    ['画像トラッキング', imageExample('cakeMenu').config],
  ])('%sの例から始めたプロジェクトでは、例の設定を伝える文で開始する', async (_, example) => {
    const base = project({
      config: example,
      title: example.title,
      publishedVersion: 1,
      timeline: [{ kind: 'user', text: exampleBubble(example.title) }],
    });
    const { deps: d, calls } = deps([message([text('できています')])]);
    const result = await runTurn(base, { kind: 'start' }, d);
    expect(calls[0]?.messages).toEqual([
      { role: 'user', content: [{ type: 'text', text: exampleMessage(example, 1) }] },
    ]);
    // 書き出したのは Claude ではないので、書き出しの印（published）は付かない
    expect(result.timeline).toEqual([
      { kind: 'user', text: exampleBubble(example.title) },
      { kind: 'assistant', text: 'できています' },
    ]);
    expect(result.publishedVersion).toBe(1);
  });

  describe('作りたいものを書いて始めたプロジェクト', () => {
    const idea = '夏祭りで金魚を集めるゲーム';
    const started = () =>
      project({ timeline: [{ kind: 'user', text: ideaBubble(idea) }], typedTexts: [idea] });
    const begun = [
      { type: 'text', text: IDEA_START },
      { type: 'text', text: idea },
    ];

    it('進め方の文と書いた文で開始する', async () => {
      const { deps: d, calls } = deps([message([text('金魚ですね')])]);
      const result = await runTurn(started(), { kind: 'start' }, d);
      expect(calls[0]?.messages).toEqual([{ role: 'user', content: begun }]);
      expect(result.timeline).toEqual([
        { kind: 'user', text: '作りたいもの: 夏祭りで金魚を集めるゲーム' },
        { kind: 'assistant', text: '金魚ですね' },
      ]);
    });

    it('開始の前に文を送ったら、書いた文を前に付ける', async () => {
      const { deps: d, calls } = deps([message([text('はい')])]);
      await runTurn(started(), { kind: 'text', text: '色は青で' }, d);
      expect(calls[0]?.messages).toEqual([
        { role: 'user', content: [...begun, { type: 'text', text: '色は青で' }] },
      ]);
    });

    it('開始が届かずに失敗しても、再送・続きの文のどちらでも、書いた文が 1 回だけ渡る', async () => {
      for (const next of [{ kind: 'retry' }, { kind: 'text', text: '色は青で' }] as const) {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const down = deps([]);
        vi.mocked(down.deps.createMessage).mockRejectedValue(new Error('down'));
        const failed = await runTurn(started(), { kind: 'start' }, down.deps);
        expect(failed.needsRetry).toBe(true);
        const { deps: d, calls } = deps([message([text('はい')])]);
        await runTurn(failed, next, d);
        const added = next.kind === 'text' ? [{ type: 'text', text: next.text }] : [];
        expect(calls[0]?.messages).toEqual([{ role: 'user', content: [...begun, ...added] }]);
      }
    });

    it('書いた文が断られたら会話から外し、次の依頼に入れない', async () => {
      const { deps: d, calls } = deps([message([], 'refusal'), message([text('はい')])]);
      const refused = await runTurn(started(), { kind: 'start' }, d);
      expect(refused.history).toEqual([
        { role: 'user', content: [{ type: 'text', text: IDEA_START }] },
      ]);
      await runTurn(refused, { kind: 'text', text: '花火の AR' }, d);
      expect(calls[1]?.messages).toEqual([
        {
          role: 'user',
          content: [
            { type: 'text', text: IDEA_START },
            { type: 'text', text: '花火の AR' },
          ],
        },
      ]);
    });

    const labels = ['用途', '雰囲気', 'オブジェクト', '機能'];
    const opening = {
      text: '何を作りますか？',
      options: [],
      multiple: false,
      allowText: false,
      questions: labels.map((label) => ({
        label,
        text: `${label}は？`,
        options: [],
        multiple: false,
        allowText: true,
      })),
    };

    it('質問は断り、1 回の返答で書き出しまで進む（R3）', async () => {
      const { deps: d, calls } = deps([
        message([ask('toolu_1')], 'tool_use'),
        message([tool('toolu_2', 'set_ar_config', config), ask('toolu_3')], 'tool_use'),
        message([text('お任せで作りました')]),
      ]);
      const result = await runTurn(started(), { kind: 'start' }, d);
      const refused = { type: 'tool_result', is_error: true, content: NO_QUESTIONS_FOR_IDEA };
      expect(calls[1]?.messages[2]?.content).toEqual([
        { ...refused, content: ONLY_QUESTIONS_FOR_IDEA, tool_use_id: 'toolu_1' },
      ]);
      expect(calls[2]?.messages[4]?.content).toContainEqual({ ...refused, tool_use_id: 'toolu_3' });
      expect(result.publishedVersion).toBe(1);
      expect(result.pendingQuestion).toBeNull();
      expect(result.timeline).toMatchObject([
        { kind: 'user' },
        { kind: 'assistant', text: 'お任せで作りました', published: true },
      ]);
    });

    it('書き出して質問を断られた後に何も言わずに終わったら、作ったことを伝える文で終える（R3）', async () => {
      const { deps: d } = deps([
        message([tool('toolu_2', 'set_ar_config', config), ask('toolu_3')], 'tool_use'),
        message([]),
      ]);
      const result = await runTurn(started(), { kind: 'start' }, d);
      expect(result.needsRetry).toBe(false);
      expect(result.timeline.at(-1)).toMatchObject({
        kind: 'assistant',
        text: 'お任せで作りました。変えたいところがあれば、いつでも教えてください。',
      });
    });

    it('質問を断られたまま何も書き出さずに終わったら失敗にし、再送でも質問は断る（R5）', async () => {
      const { deps: d } = deps([
        message([ask('toolu_1')], 'tool_use'),
        message([]),
        message([ask('toolu_2')], 'tool_use'),
        message([tool('toolu_3', 'set_ar_config', config)], 'tool_use'),
        message([text('できました')]),
      ]);
      const failed = await runTurn(started(), { kind: 'start' }, d);
      expect(failed.needsRetry).toBe(true);
      expect(failed.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.failed });
      const retried = await runTurn(failed, { kind: 'retry' }, d);
      expect(retried.pendingQuestion).toBeNull();
      expect(retried.publishedVersion).toBe(1);
    });

    it('質問を断られた後に文で聞いて終わったら、その文を会話に残し、答えた後も質問せずに作りきる（R5）', async () => {
      const { deps: d, calls } = deps([
        message([ask('toolu_1')], 'tool_use'),
        message([text('和風と洋風のどちらにしますか？')]),
        message([ask('toolu_2')], 'tool_use'),
        message([tool('toolu_3', 'set_ar_config', config)], 'tool_use'),
        message([text('できました')]),
      ]);
      const stopped = await runTurn(started(), { kind: 'start' }, d);
      expect(stopped.needsRetry).toBe(false);
      const result = await runTurn(stopped, { kind: 'text', text: '和風で' }, d);
      expect(JSON.stringify(calls[2]?.messages)).toContain('和風と洋風のどちらにしますか？');
      expect(result.pendingQuestion).toBeNull();
      expect(result.publishedVersion).toBe(1);
    });

    it('書き出しに失敗したまま文で終わったら、失敗にして文は会話に残す。続きが断られても書いた文は残る（R5）', async () => {
      const broken = { ...config, layout: { type: 'ring', distance: 0 } };
      const { deps: d, calls } = deps([
        message([tool('toolu_2', 'set_ar_config', broken)], 'tool_use'),
        message([text('リンク無しで作ってもよいですか？')]),
        message([], 'refusal'),
        message([tool('toolu_3', 'set_ar_config', config)], 'tool_use'),
        message([text('できました')]),
      ]);
      const failed = await runTurn(started(), { kind: 'start' }, d);
      expect(failed.needsRetry).toBe(true);
      expect(failed.timeline.slice(-2)).toEqual([
        { kind: 'assistant', text: 'リンク無しで作ってもよいですか？' },
        { kind: 'error', text: MESSAGES.failed },
      ]);
      // 続きが画像の添付なら用途を聞くので、質問を禁じる文は入れない
      expect(UNMADE_NOTE).toBe('（AR はまだ書き出せていません）');
      const note = { type: 'text', text: UNMADE_NOTE };
      expect(failed.history.at(-1)).toEqual({ role: 'user', content: [note] });
      const refused = await runTurn(failed, { kind: 'text', text: '断られる文' }, d);
      const result = await runTurn(refused, { kind: 'text', text: 'はい' }, d);
      const told = JSON.stringify(calls[3]?.messages);
      expect(told).toContain(idea);
      expect(told).toContain('リンク無しで作ってもよいですか？');
      expect(told).not.toContain('断られる文');
      expect(result.publishedVersion).toBe(1);
    });

    it('再送も途中で失敗した後の文が断られても、書いた文は残る（R5）', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const broken = { ...config, layout: { type: 'ring', distance: 0 } };
      const { deps: d, calls } = deps([
        message([tool('toolu_1', 'set_ar_config', broken)], 'tool_use'),
        message([text('お任せで作りました')]),
        message([tool('toolu_2', 'set_ar_config', broken)], 'tool_use'),
        new Error('500'),
        message([], 'refusal'),
        message([text('はい')]),
      ]);
      let record = await runTurn(started(), { kind: 'start' }, d);
      record = await runTurn(record, { kind: 'retry' }, d);
      record = await runTurn(record, { kind: 'text', text: '断られる文' }, d);
      await runTurn(record, { kind: 'text', text: '青くして' }, d);
      const told = JSON.stringify(calls[5]?.messages);
      expect(told).toContain(idea);
      expect(told).not.toContain('断られる文');
      // こちらが挟んだ事実の知らせは残し、書いた文を取り消したと読まれる印は入れない
      expect(told).toContain(UNMADE_NOTE);
      expect(told).not.toContain(WITHDRAWN);
    });

    it('書き出しに失敗した後の再送が断られたら、書いた文も会話から外す（R5）', async () => {
      const broken = { ...config, layout: { type: 'ring', distance: 0 } };
      const { deps: d, calls } = deps([
        message([tool('toolu_2', 'set_ar_config', broken)], 'tool_use'),
        message([text('お任せで作りました')]),
        message([], 'refusal'),
        message([text('はい')]),
      ]);
      const failed = await runTurn(started(), { kind: 'start' }, d);
      const refused = await runTurn(failed, { kind: 'retry' }, d);
      await runTurn(refused, { kind: 'text', text: '花火の AR' }, d);
      const told = JSON.stringify(calls[3]?.messages);
      expect(told).not.toContain(idea);
      expect(told).toContain('花火の AR');
    });

    it('書き出した後に失敗して再送しても、書いた文から作るときの断り方と締めの文にする（R3）', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const { deps: d, calls } = deps([
        message([tool('toolu_1', 'set_ar_config', config)], 'tool_use'),
        new Error('500'),
        message([ask('toolu_2')], 'tool_use'),
        message([]),
      ]);
      const failed = await runTurn(started(), { kind: 'start' }, d);
      expect(failed).toMatchObject({ publishedVersion: 1, needsRetry: true });
      const result = await runTurn(failed, { kind: 'retry' }, d);
      expect(JSON.stringify(calls[3]?.messages)).toContain(NO_QUESTIONS_FOR_IDEA);
      expect(result.timeline.at(-1)).toMatchObject({
        kind: 'assistant',
        text: 'お任せで作りました。変えたいところがあれば、いつでも教えてください。',
      });
    });

    it('書いた文が断られた後に内容を変えて送っても、質問せずに作りきる（R5）', async () => {
      const { deps: d } = deps([
        message([], 'refusal'),
        message([ask('toolu_1')], 'tool_use'),
        message([tool('toolu_2', 'set_ar_config', config)], 'tool_use'),
        message([text('できました')]),
      ]);
      const refused = await runTurn(started(), { kind: 'start' }, d);
      const result = await runTurn(refused, { kind: 'text', text: '花火の AR' }, d);
      expect(result.pendingQuestion).toBeNull();
      expect(result.publishedVersion).toBe(1);
    });

    it('何を作りたいか読み取れないときの最初の 4 問は出し、答えた後はいつもどおり質問する（R8）', async () => {
      const { deps: d } = deps([
        message([ask('toolu_0')], 'tool_use'),
        message([tool('toolu_1', 'ask_user', opening), ask('toolu_x')], 'tool_use'),
        message([ask('toolu_2')], 'tool_use'),
      ]);
      const asked = await runTurn(started(), { kind: 'start' }, d);
      expect(asked.pendingQuestion?.id).toBe('toolu_1');
      expect(asked.timeline.at(-1)?.kind).toBe('question');
      const answer: TurnInput = {
        kind: 'answer',
        questionId: 'toolu_1',
        choices: [],
        text: '',
        parts: labels.map((_, i) => ({ choices: [], text: i === 0 ? 'お店の宣伝' : '' })),
      };
      const result = await runTurn(asked, answer, d);
      expect(result.pendingQuestion?.id).toBe('toolu_2');
    });

    it('作りきった後の送信では、いつもどおり質問する（R3）', async () => {
      const { deps: d } = deps([
        message([tool('toolu_2', 'set_ar_config', config)], 'tool_use'),
        message([text('できました')]),
        message([ask('toolu_3')], 'tool_use'),
      ]);
      const made = await runTurn(started(), { kind: 'start' }, d);
      const result = await runTurn(made, { kind: 'text', text: '雰囲気を変えたい' }, d);
      expect(result.pendingQuestion?.id).toBe('toolu_3');
    });

    describe('かざす画像が要るとき（R10）', () => {
      const target = {
        text: 'かざす画像を送ってください',
        options: [],
        multiple: false,
        allowText: false,
        image: true,
        purpose: 'target',
      };
      const poster = {
        file: 'image-1.jpg',
        width: 1200,
        height: 1600,
        bytes: 1000,
        target: { features: 9 },
      };
      const waiting = async () => {
        const { deps: d } = deps([message([tool('toolu_t', 'ask_user', target)], 'tool_use')]);
        return runTurn({ ...started(), uploads: [] }, { kind: 'start' }, d);
      };
      const upload: TurnInput = { kind: 'upload', image: poster, questionId: 'toolu_t' };
      const { arType: _, ...trackingInput } = itConfig;

      it('画像のカードは出し、届いたら、模様が少なくても質問せずに作りきる', async () => {
        const asked = await waiting();
        expect(asked.pendingQuestion).toMatchObject({ id: 'toolu_t', purpose: 'target' });
        const { deps: d, calls } = deps([
          message([ask('toolu_1')], 'tool_use'),
          message([tool('toolu_2', 'set_image_tracking_config', trackingInput)], 'tool_use'),
          message([text('作りました')]),
        ]);
        const sent = {
          ...asked,
          uploads: [poster],
          media: [{ file: 'video-1.mp4', kind: 'video' as const, bytes: 1000, seconds: 30 }],
          typedTexts: ['https://example.com/product'],
        };
        const result = await runTurn(sent, upload, d);
        const answer = uploadAnswer(poster, 'target', true);
        expect(calls[0]?.messages.at(-1)?.content).toEqual([
          { type: 'tool_result', tool_use_id: 'toolu_t', content: answer },
        ]);
        expect(answer).toContain('聞かずにこのまま使い');
        expect(answer).not.toContain('ask_user');
        expect(result.pendingQuestion).toBeNull();
        expect(result.publishedVersion).toBe(1);
      });

      it('画像の代わりに文を送っても、質問せずに作りきる', async () => {
        const { deps: d } = deps([
          message([ask('toolu_1')], 'tool_use'),
          message([tool('toolu_2', 'set_ar_config', config)], 'tool_use'),
          message([text('作りました')]),
        ]);
        const asked = { ...(await waiting()), uploads: project().uploads };
        const result = await runTurn(asked, { kind: 'text', text: '画像はまだ無いです' }, d);
        expect(result.pendingQuestion).toBeNull();
        expect(result.publishedVersion).toBe(1);
      });

      it('カードに質問を書いたら、答えてからカードをもう 1 度だけ出せる', async () => {
        const { deps: d } = deps([
          message([text('大丈夫です'), tool('toolu_t2', 'ask_user', target)], 'tool_use'),
          message([tool('toolu_t3', 'ask_user', target)], 'tool_use'),
          message([text('360 度で作ります')]),
        ]);
        const typed: TurnInput = { kind: 'text', text: 'スマホの写真でもいい？' };
        const again = await runTurn(await waiting(), typed, d);
        expect(again.pendingQuestion?.id).toBe('toolu_t2');
        expect((await runTurn(again, typed, d)).pendingQuestion).toBeNull();
      });

      it('届いた後の返答が失敗しても、再送・続きの文のどちらでも質問は断る', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const sent = { ...(await waiting()), uploads: [poster] };
        const failed = await runTurn(sent, upload, deps([new Error('500')]).deps);
        for (const next of [{ kind: 'retry' }, { kind: 'text', text: '青く' }] as const) {
          const { deps: d, calls } = deps([
            message([ask('toolu_1')], 'tool_use'),
            message([text('はい')]),
          ]);
          expect((await runTurn(failed, next, d)).pendingQuestion).toBeNull();
          // 届いた画像は 1 回だけ伝わる
          const told = JSON.stringify(calls[0]?.messages);
          expect(told.split('ファイル名 image-1.jpg')).toHaveLength(2);
        }
      });

      it('届いた画像の回答が断られても、届いたことは会話に残す', async () => {
        const sent = { ...(await waiting()), uploads: [poster] };
        const result = await runTurn(sent, upload, deps([message([], 'refusal')]).deps);
        expect(JSON.stringify(result.history)).toContain('聞かずにこのまま使い');
      });
    });
  });

  it('例の設定を伝える前に文を送ったら、例の設定を伝える文を前に付ける（いままでの始め方では付けない）', async () => {
    const example = exampleConfig('starHunt');
    const { deps: d, calls } = deps([message([text('はい')]), message([text('はい')])]);
    await runTurn(
      project({ config: example, publishedVersion: 1 }),
      { kind: 'text', text: '店名を入れて' },
      d,
    );
    expect(calls[0]?.messages).toEqual([
      {
        role: 'user',
        content: [
          { type: 'text', text: exampleMessage(example, 1) },
          { type: 'text', text: '店名を入れて' },
        ],
      },
    ]);
    await runTurn(project(), { kind: 'text', text: '夜の森' }, d);
    expect(calls[1]?.messages).toEqual([
      { role: 'user', content: [{ type: 'text', text: '夜の森' }] },
    ]);
  });

  it('例から始めた開始の依頼が断られても、例の設定を伝えた文は会話に残す', async () => {
    const example = exampleConfig('starHunt');
    const { deps: d, calls } = deps([
      message([text('できません')], 'refusal'),
      message([text('はい')]),
    ]);
    const result = await runTurn(
      project({ config: example, publishedVersion: 1 }),
      { kind: 'start' },
      d,
    );
    expect(result.history).toEqual([
      { role: 'user', content: [{ type: 'text', text: exampleMessage(example, 1) }] },
    ]);
    // 続けて送っても、例の設定は 1 回だけ渡る
    await runTurn(result, { kind: 'text', text: '店名を入れて' }, d);
    expect(JSON.stringify(calls[1]?.messages).split('用途別の例「')).toHaveLength(2);
    expect(JSON.stringify(calls[1]?.messages)).toContain('店名を入れて');
  });

  it('会話が始まっていれば開始できない', async () => {
    const { deps: d } = deps([]);
    await expect(runTurn(questionedProject(), { kind: 'start' }, d)).rejects.toThrow(
      new TurnInputError('会話はもう始まっています'),
    );
  });

  it('回答は保留していた他の結果と一緒に tool_result として返す', async () => {
    const { deps: d, calls } = deps([message([text('いいですね')])]);
    const result = await runTurn(
      questionedProject(),
      { kind: 'answer', questionId: 'toolu_q', choices: ['night'], text: '星も' },
      d,
    );
    expect(calls[0]?.messages.at(-1)).toEqual({
      role: 'user',
      content: [
        { type: 'tool_result', tool_use_id: 'toolu_other', content: 'ok' },
        { type: 'tool_result', tool_use_id: 'toolu_q', content: '夜 / 星も' },
      ],
    });
    expect(result.pendingQuestion).toBeNull();
    expect(result.pendingToolUseId).toBeNull();
    expect(result.pendingToolResults).toEqual([]);
    expect(result.timeline.slice(0, 1)).toMatchObject([{ kind: 'question', answer: '夜 / 星も' }]);
    expect(result.timeline.slice(1)).toEqual([
      { kind: 'user', text: '夜 / 星も' },
      { kind: 'assistant', text: 'いいですね' },
    ]);
    // リンクに使える URL を数えるため、自由記述に打った文だけを残す（選択肢のラベルは Claude が書いたもの）
    expect(result.typedTexts).toEqual(['星も']);
  });

  it('景色の見本を選んだ回答には、Claude にだけ景色の id を添える（scene-choice-samples.md の R7）', async () => {
    const { deps: d, calls } = deps([message([text('夕焼けの海辺にしました')])]);
    const record = questionedProject();
    const options = [{ label: '海辺：明るい', value: 'beach-sunset' }];
    record.pendingQuestion = { ...(record.pendingQuestion as Question), options };
    const result = await runTurn(
      record,
      { kind: 'answer', questionId: 'toolu_q', choices: ['beach-sunset'], text: '' },
      d,
    );
    expect(JSON.stringify(calls[0]?.messages.at(-1))).toContain(
      '海辺：明るい\\n（選んだ見本の景色の id: beach-sunset。',
    );
    expect(result.timeline[0]).toMatchObject({ answer: '海辺：明るい' });
    expect(result.timeline[1]).toEqual({ kind: 'user', text: '海辺：明るい' });
  });

  it('季節・行事の見本を選んだ回答には、Claude にだけセットの値を添える（season-choice-samples.md の R4）', async () => {
    const { deps: d, calls } = deps([message([text('クリスマスにしました')])]);
    const record = questionedProject();
    const options = [{ label: '贈り物に合う', value: 'season-christmas' }];
    record.pendingQuestion = { ...(record.pendingQuestion as Question), options };
    const result = await runTurn(
      record,
      { kind: 'answer', questionId: 'toolu_q', choices: ['season-christmas'], text: '' },
      d,
    );
    expect(JSON.stringify(calls[0]?.messages.at(-1))).toContain(
      '贈り物に合う\\n（選んだ見本の季節・行事のセット: ',
    );
    expect(result.timeline[0]).toMatchObject({ answer: '贈り物に合う' });
    expect(result.timeline[1]).toEqual({ kind: 'user', text: '贈り物に合う' });
  });

  it('型の見本を選んだ回答には、Claude にだけプリセットの値を添える（preset-choice-samples.md の R4）', async () => {
    const { deps: d, calls } = deps([message([text('宝探しにしました')])]);
    const record = questionedProject();
    const options = [{ label: 'わくわく', value: 'preset-treasureHunt' }];
    record.pendingQuestion = { ...(record.pendingQuestion as Question), options };
    const result = await runTurn(
      record,
      { kind: 'answer', questionId: 'toolu_q', choices: ['preset-treasureHunt'], text: '夜の森で' },
      d,
    );
    expect(JSON.stringify(calls[0]?.messages.at(-1))).toContain(
      'わくわく / 夜の森で\\n（選んだ見本のプリセットの値: treasureHunt。',
    );
    expect(result.timeline[0]).toMatchObject({ answer: 'わくわく / 夜の森で' });
    expect(result.timeline[1]).toEqual({ kind: 'user', text: 'わくわく / 夜の森で' });
  });

  it('形の見本を選んだ回答には、Claude にだけ形の値を添える（shape-choice-samples.md の R4）', async () => {
    const { deps: d, calls } = deps([message([text('星にしました')])]);
    const record = questionedProject();
    const options = [{ label: 'きらきら', value: 'shape-star' }];
    record.pendingQuestion = { ...(record.pendingQuestion as Question), options };
    const result = await runTurn(
      record,
      { kind: 'answer', questionId: 'toolu_q', choices: ['shape-star'], text: '大きめに' },
      d,
    );
    expect(JSON.stringify(calls[0]?.messages.at(-1))).toContain(
      'きらきら / 大きめに\\n（選んだ見本の形の shape: star。',
    );
    expect(result.timeline[0]).toMatchObject({ answer: 'きらきら / 大きめに' });
    expect(result.timeline[1]).toEqual({ kind: 'user', text: 'きらきら / 大きめに' });
  });

  it('演出の見本を選んだ回答には、Claude にだけ演出の値を添える（ambient-choice-samples.md の R4）', async () => {
    const { deps: d, calls } = deps([message([text('雪にしました')])]);
    const record = questionedProject();
    const options = [{ label: 'しずかに', value: 'particle-snow' }];
    record.pendingQuestion = { ...(record.pendingQuestion as Question), options };
    const result = await runTurn(
      record,
      { kind: 'answer', questionId: 'toolu_q', choices: ['particle-snow'], text: '青い雪で' },
      d,
    );
    expect(JSON.stringify(calls[0]?.messages.at(-1))).toContain(
      'しずかに / 青い雪で\\n（選んだ見本の周囲の演出の type: snow。',
    );
    expect(result.timeline[0]).toMatchObject({ answer: 'しずかに / 青い雪で' });
    expect(result.timeline[1]).toEqual({ kind: 'user', text: 'しずかに / 青い雪で' });
  });

  it('模様の見本を選んだ回答には、Claude にだけ模様の値を添える（pattern-choice-samples.md の R4）', async () => {
    const { deps: d, calls } = deps([message([text('模様を敷きました')])]);
    const record = questionedProject();
    const options = [{ label: '和のふんいき', value: 'pattern-waves' }];
    record.pendingQuestion = { ...(record.pendingQuestion as Question), options };
    const result = await runTurn(
      record,
      { kind: 'answer', questionId: 'toolu_q', choices: ['pattern-waves'], text: 'ボタンは紺で' },
      d,
    );
    expect(JSON.stringify(calls[0]?.messages.at(-1))).toContain(
      '和のふんいき / ボタンは紺で\\n（選んだ見本の LP の背景の模様の lp.pattern: waves。',
    );
    expect(result.timeline[0]).toMatchObject({ answer: '和のふんいき / ボタンは紺で' });
    expect(result.timeline[1]).toEqual({ kind: 'user', text: '和のふんいき / ボタンは紺で' });
  });

  it('枠の見本を選んだ回答には、Claude にだけ枠の値を添える（photo-frame-choice-samples.md の R4）', async () => {
    const { deps: d, calls } = deps([message([text('枠を付けました')])]);
    const record = questionedProject();
    const options = [{ label: '春らしく', value: 'frame-sakura' }];
    record.pendingQuestion = { ...(record.pendingQuestion as Question), options };
    const result = await runTurn(
      record,
      { kind: 'answer', questionId: 'toolu_q', choices: ['frame-sakura'], text: '文字は店名で' },
      d,
    );
    expect(JSON.stringify(calls[0]?.messages.at(-1))).toContain(
      '春らしく / 文字は店名で\\n（選んだ見本の写真の枠の ui.photoFrame: sakura。',
    );
    expect(result.timeline[0]).toMatchObject({ answer: '春らしく / 文字は店名で' });
    expect(result.timeline[1]).toEqual({ kind: 'user', text: '春らしく / 文字は店名で' });
  });

  it('並べ方の見本を選んだ回答には、Claude にだけ型の値を添える（layout-choice-samples.md の R4）', async () => {
    const { deps: d, calls } = deps([message([text('並べ替えました')])]);
    const record = questionedProject();
    const options = [{ label: '順に昇る', value: 'layout-spiral' }];
    record.pendingQuestion = { ...(record.pendingQuestion as Question), options };
    const result = await runTurn(
      record,
      { kind: 'answer', questionId: 'toolu_q', choices: ['layout-spiral'], text: 'もう少し遠くに' },
      d,
    );
    expect(JSON.stringify(calls[0]?.messages.at(-1))).toContain(
      '順に昇る / もう少し遠くに\\n（選んだ見本の並べ方の layout.type: spiral。',
    );
    expect(result.timeline[0]).toMatchObject({ answer: '順に昇る / もう少し遠くに' });
    expect(result.timeline[1]).toEqual({ kind: 'user', text: '順に昇る / もう少し遠くに' });
  });

  it('揺れ方の見本を選んだ回答には、Claude にだけ揺れ方の値を添える（motion-choice-samples.md の R5）', async () => {
    const { deps: d, calls } = deps([message([text('動かしました')])]);
    const record = questionedProject();
    const options = [{ label: '元気に跳ねる', value: 'motion-bounce' }];
    record.pendingQuestion = { ...(record.pendingQuestion as Question), options };
    const result = await runTurn(
      record,
      { kind: 'answer', questionId: 'toolu_q', choices: ['motion-bounce'], text: '箱だけに' },
      d,
    );
    expect(JSON.stringify(calls[0]?.messages.at(-1))).toContain(
      '元気に跳ねる / 箱だけに\\n（選んだ見本の揺れ方の motion: bounce。',
    );
    expect(result.timeline[0]).toMatchObject({ answer: '元気に跳ねる / 箱だけに' });
    expect(result.timeline[1]).toEqual({ kind: 'user', text: '元気に跳ねる / 箱だけに' });
  });

  it('登場の見本を選んだ回答には、Claude にだけ登場のしかたの値を添える（entrance-choice-samples.md の R6）', async () => {
    const { deps: d, calls } = deps([message([text('動かしました')])]);
    const record = questionedProject();
    const options = [{ label: '贈り物らしく', value: 'entrance-drop' }];
    record.pendingQuestion = { ...(record.pendingQuestion as Question), options };
    const result = await runTurn(
      record,
      { kind: 'answer', questionId: 'toolu_q', choices: ['entrance-drop'], text: 'ゆっくりめで' },
      d,
    );
    expect(JSON.stringify(calls[0]?.messages.at(-1))).toContain(
      '贈り物らしく / ゆっくりめで\\n（選んだ見本の登場のしかたの features.entrance: drop。',
    );
    expect(result.timeline[0]).toMatchObject({ answer: '贈り物らしく / ゆっくりめで' });
    expect(result.timeline[1]).toEqual({ kind: 'user', text: '贈り物らしく / ゆっくりめで' });
  });

  it('季節・行事を選ぶ質問には、一緒に変わる物を足し、並べ方の断りは最後のままにする（season-choice-samples.md の R5）', async () => {
    const aquarium = exampleConfig('aquarium');
    const { deps: d } = deps([
      message([
        tool('t1', 'ask_user', {
          text: 'どの季節に合わせますか？',
          options: [
            { label: 'クリスマス', value: 'season-christmas' },
            { label: 'らせん', value: 'layout-spiral' },
          ],
          multiple: false,
          allowText: true,
        }),
      ]),
    ]);
    const result = await runTurn(
      project({
        config: {
          ...aquarium,
          layout: { type: 'manual' },
          lp: { ...aquarium.lp, background: { type: 'blurredPanorama' } },
        },
      }),
      { kind: 'text', text: '季節に合わせたい' },
      d,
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
    const { deps: d, calls } = deps([
      message([tool('t1', 'ask_user', season('season-christmas'))], 'tool_use'),
      message([tool('t2', 'ask_user', season('partseason-christmas'))], 'tool_use'),
    ]);
    const result = await runTurn(
      project({ config: itConfig }),
      { kind: 'text', text: '季節に合わせたい' },
      d,
    );
    expect(calls[1]?.messages.at(-1)?.content).toEqual([
      {
        type: 'tool_result',
        tool_use_id: 't1',
        is_error: true,
        content:
          'いまの AR は画像トラッキングです。季節・行事の選択肢の value は partseason- で始めてください。',
      },
    ]);
    expect(result.pendingQuestion?.id).toBe('t2');
  });

  it('手で置いた物の並べ方を選ぶ質問には、位置が変わることを足して出す（layout-choice-samples.md の R5）', async () => {
    const { deps: d } = deps([
      message([
        tool('t1', 'ask_user', {
          text: 'どの並べ方にしますか？',
          options: [{ label: 'らせん', value: 'layout-spiral' }],
          multiple: false,
          allowText: true,
        }),
      ]),
    ]);
    const config = { ...exampleConfig('aquarium'), layout: { type: 'manual' } as const };
    const result = await runTurn(
      project({ config }),
      { kind: 'text', text: '並べ方を変えたい' },
      d,
    );
    expect(result.pendingQuestion?.text).toBe(
      'どの並べ方にしますか？ いまは物を 1 つずつ好きな場所に置いているので、並べ方を選ぶと、置いた場所が変わります。',
    );
    expect(result.timeline.at(-1)).toMatchObject({
      kind: 'question',
      question: result.pendingQuestion,
    });
  });

  it('聞いて選んだ環境音の回答には、Claude にだけ音の値を添える（sound-choice-samples.md の R5）', async () => {
    const { deps: d, calls } = deps([message([text('音を付けました')])]);
    const record = questionedProject();
    const options = [{ label: '涼しげ', value: 'sound-windchime' }];
    record.pendingQuestion = { ...(record.pendingQuestion as Question), options };
    const result = await runTurn(
      record,
      { kind: 'answer', questionId: 'toolu_q', choices: ['sound-windchime'], text: '' },
      d,
    );
    expect(JSON.stringify(calls[0]?.messages.at(-1))).toContain(
      '涼しげ\\n（選んだ環境音の features.ambientSound: windchime。',
    );
    expect(result.timeline[1]).toEqual({ kind: 'user', text: '涼しげ' });
  });

  it('見本で選んだ LP の部品の回答には、Claude にだけ部品の種類を添える（lp-part-choice-samples.md の R4）', async () => {
    const { deps: d, calls } = deps([message([text('手順を教えてください')])]);
    const record = questionedProject();
    const options = [
      { label: '応募の手順', value: 'lpblock-steps' },
      { label: '特典', value: 'lpblock-callout' },
    ];
    const pending = record.pendingQuestion as Question;
    record.pendingQuestion = { ...pending, options, multiple: true };
    const choices = ['lpblock-steps', 'lpblock-callout'];
    const result = await runTurn(
      record,
      { kind: 'answer', questionId: 'toolu_q', choices, text: '' },
      d,
    );
    expect(JSON.stringify(calls[0]?.messages.at(-1))).toContain(
      '応募の手順、特典\\n（選んだ見本の LP の部品の lp.blocks[].type: steps、callout。',
    );
    expect(result.timeline[1]).toEqual({ kind: 'user', text: '応募の手順、特典' });
  });

  it('聞いて選んだ押したときの音の回答には、Claude にだけ音の値を添える（tap-sound-choice-samples.md の R4）', async () => {
    const { deps: d, calls } = deps([message([text('音を付けました')])]);
    const record = questionedProject();
    const options = [{ label: 'お祭りらしく', value: 'tapsound-drum' }];
    record.pendingQuestion = { ...(record.pendingQuestion as Question), options };
    const result = await runTurn(
      record,
      { kind: 'answer', questionId: 'toolu_q', choices: ['tapsound-drum'], text: '' },
      d,
    );
    expect(JSON.stringify(calls[0]?.messages.at(-1))).toContain(
      'お祭りらしく\\n（選んだ押したときの音の features.tapSound: drum。',
    );
    expect(result.timeline[1]).toEqual({ kind: 'user', text: 'お祭りらしく' });
  });

  it('見た目の見本を選んだ回答には、Claude にだけ LP の値を添える（look-choice-samples.md の R4）', async () => {
    const { deps: d, calls } = deps([message([text('和にしました')])]);
    const record = questionedProject();
    const options = [{ label: '落ち着いた感じ', value: 'look-japanese' }];
    record.pendingQuestion = { ...(record.pendingQuestion as Question), options };
    const result = await runTurn(
      record,
      {
        kind: 'answer',
        questionId: 'toolu_q',
        choices: ['look-japanese'],
        text: 'ボタンは青に',
      },
      d,
    );
    const sent = JSON.stringify(calls[0]?.messages.at(-1));
    expect(sent).toContain('落ち着いた感じ / ボタンは青に\\n（選んだ見本の LP の見た目: ');
    for (const value of ['#F7F2E7', '#B3312D', 'mincho', 'square']) expect(sent).toContain(value);
    expect(result.timeline[0]).toMatchObject({ answer: '落ち着いた感じ / ボタンは青に' });
    expect(result.timeline[1]).toEqual({ kind: 'user', text: '落ち着いた感じ / ボタンは青に' });
  });

  it('景色めぐりと自動で見回すを一緒に選ぶと、景色が自動で進むことを Claude に伝える（scene-tour-auto.md の R7）', () => {
    expect(SYSTEM_PROMPT).toContain(
      '店頭の画面・展示のように置いたまま見せるときは、自動で見回す（features.autoLook）も一緒に提案する',
    );
    expect(SYSTEM_PROMPT).toContain(
      '20 秒ごとに次の景色へ自動で進む（画面に触ると止まる。進むまでの秒は選べない）',
    );
  });

  it('LP の見た目を選んでもらうときの決まりを Claude に伝える（look-choice-samples.md の R5）', () => {
    const rule = SYSTEM_PROMPT.split('\n').find((line) =>
      line.startsWith('- LP（開始画面）の雰囲気・見た目・書体を変えたい'),
    );
    for (const part of [
      '2〜4 個',
      'いまの LP と 6 つの項目が全部同じセットを除いて',
      'lp にそのまま書き、部品・揃え・縦の位置は変えずに書き出す',
      '背景が画像・ぼかし・ゆっくり回す景色なら、選ぶとセットの色の背景に替わること',
      '隠れていた模様',
      '置いた物の色や景色も合わせて変えられること',
      '合うセットが 1 つに決まるときは、聞かずに書き出してよい',
      '背景が画像・ぼかし・ゆっくり回す景色なら、聞かずに書き出さず',
      LOOK_EDIT_RULE,
    ]) {
      expect(rule).toContain(part);
    }
  });

  it('色の見本を選んだ回答には、Claude にだけ色を添える（color-choice-samples.md の R4）', async () => {
    const { deps: d, calls } = deps([message([text('紺と金にしました')])]);
    const record = questionedProject();
    const options = [{ label: '紺と金', value: 'navy', colors: ['#14213D', '#FCA311'] }];
    record.pendingQuestion = { ...(record.pendingQuestion as Question), options };
    const result = await runTurn(
      record,
      { kind: 'answer', questionId: 'toolu_q', choices: ['navy'], text: 'ボタンは赤に' },
      d,
    );
    expect(JSON.stringify(calls[0]?.messages.at(-1))).toContain(
      '紺と金 / ボタンは赤に\\n（選んだ見本の色: 「紺と金」= #14213D・#FCA311。',
    );
    // 見本を選んだうえで書いた直しが、見本の色に負けないようにする
    expect(JSON.stringify(calls[0]?.messages.at(-1))).toContain(
      '自由に書いた直しがあれば、そこだけは書かれたとおりにする',
    );
    expect(result.timeline[0]).toMatchObject({ answer: '紺と金 / ボタンは赤に' });
    expect(result.timeline[1]).toEqual({ kind: 'user', text: '紺と金 / ボタンは赤に' });
  });

  it('まとめた質問への回答は、質問ごとの「見出し: 答え」の行で返す', async () => {
    const bundle: Question = {
      id: 'toolu_q',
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
          allowText: true,
        },
        { label: '雰囲気', text: '雰囲気は？', options: [], multiple: false, allowText: true },
      ],
    };
    const base = questionedProject();
    const bundled = project({
      ...base,
      pendingQuestion: bundle,
      timeline: [{ kind: 'question', question: bundle, answer: null }],
    });
    const { deps: d, calls } = deps([message([text('いいですね')])]);
    const result = await runTurn(
      bundled,
      {
        kind: 'answer',
        questionId: 'toolu_q',
        choices: [],
        text: '',
        parts: [
          { choices: ['event'], text: '子ども向け' },
          { choices: [], text: '' },
        ],
      },
      d,
    );
    const answer = '用途: イベント / 子ども向け\n雰囲気: お任せ';
    expect(calls[0]?.messages.at(-1)).toEqual({
      role: 'user',
      content: [
        { type: 'tool_result', tool_use_id: 'toolu_other', content: 'ok' },
        { type: 'tool_result', tool_use_id: 'toolu_q', content: answer },
      ],
    });
    expect(result.timeline).toEqual([
      { kind: 'question', question: bundle, answer },
      { kind: 'user', text: answer },
      { kind: 'assistant', text: 'いいですね' },
    ]);
    expect(result.pendingQuestion).toBeNull();
    expect(result.typedTexts).toEqual(['子ども向け']);
  });

  it('まとめた質問への全部空欄・形の違う回答は受け付けない', async () => {
    const bundle: Question = {
      id: 'toolu_q',
      text: '前置き',
      options: [],
      multiple: false,
      allowText: false,
      image: false,
      parts: [
        { label: 'a', text: 'a？', options: [], multiple: false, allowText: true },
        { label: 'b', text: 'b？', options: [], multiple: false, allowText: true },
      ],
    };
    const bundled = project({ ...questionedProject(), pendingQuestion: bundle });
    const {
      deps: d,
      deps: { createMessage },
    } = deps([]);
    const empty = { choices: [], text: '' };
    await expect(
      runTurn(
        bundled,
        { kind: 'answer', questionId: 'toolu_q', ...empty, parts: [empty, empty] },
        d,
      ),
    ).rejects.toThrow(new TurnInputError('選択肢を選ぶか、自由に書いてください'));
    await expect(
      runTurn(bundled, { kind: 'answer', questionId: 'toolu_q', ...empty, parts: [empty] }, d),
    ).rejects.toThrow(new TurnInputError('回答の形が正しくありません'));
    await expect(
      runTurn(
        questionedProject(),
        { kind: 'answer', questionId: 'toolu_q', choices: ['night'], text: '', parts: [] },
        d,
      ),
    ).rejects.toThrow(new TurnInputError('回答の形が正しくありません'));
    expect(createMessage).not.toHaveBeenCalled();
  });

  it('別の質問への回答・空の回答は受け付けない', async () => {
    const {
      deps: d,
      deps: { createMessage },
    } = deps([]);
    await expect(
      runTurn(questionedProject(), { kind: 'answer', questionId: 'x', choices: [], text: 'a' }, d),
    ).rejects.toThrow(new TurnInputError('この質問にはもう答えられません'));
    await expect(
      runTurn(project(), { kind: 'answer', questionId: 'toolu_q', choices: [], text: 'a' }, d),
    ).rejects.toThrow(TurnInputError);
    await expect(
      runTurn(
        questionedProject(),
        { kind: 'answer', questionId: 'toolu_q', choices: [], text: '' },
        d,
      ),
    ).rejects.toThrow(new TurnInputError('選択肢を選ぶか、自由に書いてください'));
    await expect(
      runTurn(
        questionedProject(),
        { kind: 'answer', questionId: 'toolu_q', choices: ['unknown'], text: '' },
        d,
      ),
    ).rejects.toThrow(new TurnInputError('回答の形が正しくありません'));
    expect(createMessage).not.toHaveBeenCalled();
  });

  it('質問が出ているときの書き込みは、その質問への答えになる', async () => {
    const { deps: d, calls } = deps([message([text('森ですね')])]);
    const result = await runTurn(
      questionedProject(),
      { kind: 'text', text: ' 森の中にしたい ' },
      d,
    );
    expect(calls[0]?.messages.at(-1)?.content).toEqual([
      { type: 'tool_result', tool_use_id: 'toolu_other', content: 'ok' },
      { type: 'tool_result', tool_use_id: 'toolu_q', content: '森の中にしたい' },
    ]);
    expect(result.timeline[0]).toMatchObject({ kind: 'question', answer: '森の中にしたい' });
    expect(result.timeline[1]).toEqual({ kind: 'user', text: '森の中にしたい' });
    expect(result.typedTexts).toEqual(['森の中にしたい']);
  });

  it('日本語を含まない発言（英語の段取りのメモ）は画面に出さない（決定 130）', async () => {
    const { deps: d } = deps([
      message([text('Next: layout.'), text('並べ方を決めましょう')], 'tool_use'),
      message([text('Next: LP design.')]),
    ]);
    const result = await runTurn(project(), { kind: 'text', text: '進めて' }, d);
    expect(result.timeline).toEqual([
      { kind: 'user', text: '進めて' },
      { kind: 'assistant', text: '並べ方を決めましょう' },
    ]);
  });

  it('日本語を含まない返答だけで終わっても、ターンは失敗にしない（決定 130）', async () => {
    const { deps: d } = deps([message([text('Sure, done.')])]);
    const result = await runTurn(project(), { kind: 'text', text: '進めて' }, d);
    // 何も出ないと分からないので、決まった文を出す
    expect(result.timeline).toEqual([
      { kind: 'user', text: '進めて' },
      { kind: 'assistant', text: HIDDEN_REPLY },
    ]);
    expect(result.history.at(-1)).toEqual({ role: 'assistant', content: [text('Sure, done.')] });
  });

  it('質問が無いときの書き込みはそのまま送る。空は受け付けない', async () => {
    const base = project({
      history: [
        { role: 'user', content: [{ type: 'text', text: START_MESSAGE }] },
        { role: 'assistant', content: [{ type: 'text', text: 'どうぞ' }] },
      ],
    });
    const { deps: d, calls } = deps([message([text('了解')])]);
    const result = await runTurn(base, { kind: 'text', text: '色を変えて' }, d);
    expect(calls[0]?.messages.at(-1)).toEqual({
      role: 'user',
      content: [{ type: 'text', text: '色を変えて' }],
    });
    expect(result.timeline).toEqual([
      { kind: 'user', text: '色を変えて' },
      { kind: 'assistant', text: '了解' },
    ]);
    await expect(runTurn(base, { kind: 'text', text: '  ' }, d)).rejects.toThrow(
      new TurnInputError('メッセージが空です'),
    );
  });

  it('チャット欄からのアップロードを伝える。質問が出ていれば答えずに次へ進んだことにする', async () => {
    const image = { file: 'image-2.png', width: 4096, height: 2048, bytes: 3 * 1024 * 1024 };
    const { deps: d, calls } = deps([message([text('受け取りました')])]);
    const result = await runTurn(
      questionedProject(),
      { kind: 'upload', image, questionId: null },
      d,
    );
    expect(calls[0]?.messages.at(-1)?.content).toEqual([
      { type: 'tool_result', tool_use_id: 'toolu_other', content: 'ok' },
      {
        type: 'tool_result',
        tool_use_id: 'toolu_q',
        content: '（ユーザーはこの質問には答えず、次のメッセージを送りました）',
      },
      {
        type: 'text',
        text: 'ユーザーがチャット欄から画像をアップロードしました（ファイル名 image-2.png、4096×2048、3.0 MB）。横:縦が 2:1 なので 360 度背景に使えます。用途（360 度背景にするか・LP に使うか・押すと出る説明の写真にするか・使わないか）を ask_user で確認してから使ってください。360 度背景なら background を { "type": "image", "file": "image-2.png" }、LP なら lp の image・logo の部品や背景の file に "image-2.png"、説明の写真なら置いた物・部品の info の photo に "image-2.png" を指定します。',
      },
    ]);
    expect(result.timeline[0]).toMatchObject({ kind: 'question', answer: null });
    expect(result.timeline[1]).toEqual({
      kind: 'notice',
      text: '画像（4096×2048）をアップロードしました',
    });
    expect(result.pendingQuestion).toBeNull();
  });

  it('チャット欄からの画像が 2:1 でない・LP の上限を超えるときはそれも伝える', () => {
    expect(
      uploadMessage({ file: 'image-3.jpg', width: 1200, height: 800, bytes: 200 * 1024 }),
    ).toBe(
      'ユーザーがチャット欄から画像をアップロードしました（ファイル名 image-3.jpg、1200×800、200 KB）。横:縦が 2:1 ではないので、360 度背景にするとゆがみます。用途（360 度背景にするか・LP に使うか・押すと出る説明の写真にするか・使わないか）を ask_user で確認してから使ってください。360 度背景なら background を { "type": "image", "file": "image-3.jpg" }、LP なら lp の image・logo の部品や背景の file に "image-3.jpg"、説明の写真なら置いた物・部品の info の photo に "image-3.jpg" を指定します。',
    );
    expect(
      uploadMessage({ file: 'image-4.jpg', width: 8192, height: 4096, bytes: 6 * 1024 * 1024 }),
    ).toContain(
      '"image-4.jpg" を指定します。この画像は LP の上限（5 MB 以下・4096×4096 画素以下）を超えるので、LP にも説明の写真にも使えません。',
    );
    expect(uploadMessage({ file: 'image-5.jpg', width: 2, height: 1, bytes: 1023 })).toContain(
      '2×1、1 KB）',
    );
    expect(uploadMessage({ file: 'image-5.jpg', width: 2, height: 1, bytes: 1025 })).toContain(
      '2×1、2 KB）',
    );
    expect(
      uploadMessage({ file: 'image-5.jpg', width: 2, height: 1, bytes: 1024 * 1024 }),
    ).toContain('2×1、1.0 MB）');
    expect(
      uploadMessage({ file: 'image-5.jpg', width: 2, height: 1, bytes: 1024 * 1024 - 1 }),
    ).toContain('2×1、1024 KB）');
  });

  it('アップロードは質問が無ければ文だけを送る', async () => {
    const base = project({
      history: [
        { role: 'user', content: [{ type: 'text', text: START_MESSAGE }] },
        { role: 'assistant', content: [{ type: 'text', text: 'どうぞ' }] },
      ],
    });
    const { deps: d, calls } = deps([message([text('はい')])]);
    await runTurn(
      base,
      {
        kind: 'upload',
        image: { file: 'image-1.jpg', width: 2, height: 1, bytes: 1 },
        questionId: null,
      },
      d,
    );
    expect(calls[0]?.messages.at(-1)?.content).toHaveLength(1);
  });

  it('画像のカードからのアップロードは、その質問への回答として渡す', async () => {
    const card = {
      id: 'toolu_q',
      text: 'ロゴを選んでください',
      options: [{ label: '画像を使わない', value: 'skip' }],
      multiple: false,
      allowText: false,
      image: true,
    };
    const base = questionedProject();
    base.pendingQuestion = card;
    base.timeline = [{ kind: 'question', question: card, answer: null }];
    const image = { file: 'image-2.png', width: 512, height: 512, bytes: 40_000 };
    const { deps: d, calls } = deps([message([text('ロゴにしました')])]);
    const result = await runTurn(base, { kind: 'upload', image, questionId: 'toolu_q' }, d);
    expect(calls[0]?.messages.at(-1)?.content).toEqual([
      { type: 'tool_result', tool_use_id: 'toolu_other', content: 'ok' },
      {
        type: 'tool_result',
        tool_use_id: 'toolu_q',
        content:
          '画像がアップロードされました（ファイル名 image-2.png、512×512）。この質問の用途に、file に "image-2.png" を指定して使ってください。押すと出る説明の写真なら、file ではなく info の photo に指定します。',
      },
    ]);
    expect(result.timeline).toEqual([
      { kind: 'question', question: card, answer: '画像をアップロードしました（512×512）' },
      { kind: 'user', text: '画像をアップロードしました（512×512）' },
      { kind: 'assistant', text: 'ロゴにしました' },
    ]);
    expect(result.pendingQuestion).toBeNull();
  });

  it('360 度背景のカードからのアップロードは、横:縦が 2:1 かどうかも回答で伝える', async () => {
    const card: Question = {
      id: 'toolu_q',
      text: '360 度カメラで撮った写真を選んでください',
      options: [{ label: '画像を使わない', value: 'skip' }],
      multiple: false,
      allowText: false,
      image: true,
      purpose: 'background',
    };
    const base = questionedProject();
    base.pendingQuestion = card;
    base.timeline = [{ kind: 'question', question: card, answer: null }];
    const image = { file: 'image-2.jpg', width: 5376, height: 2688, bytes: 6 * 1024 * 1024 };
    const { deps: d, calls } = deps([message([text('背景にしました')])]);
    const result = await runTurn(base, { kind: 'upload', image, questionId: 'toolu_q' }, d);
    expect(calls[0]?.messages.at(-1)?.content).toContainEqual({
      type: 'tool_result',
      tool_use_id: 'toolu_q',
      content:
        '画像がアップロードされました（ファイル名 image-2.jpg、5376×2688）。横:縦が 2:1 なので 360 度背景に使えます。この質問の用途に、file に "image-2.jpg" を指定して使ってください。',
    });
    // 2:1 かどうかは Claude にだけ伝え、画面には吹き出し 1 つだけを足す
    expect(result.timeline).toEqual([
      {
        kind: 'question',
        question: card,
        answer: '画像をアップロードしました（5376×2688）',
      },
      { kind: 'user', text: '画像をアップロードしました（5376×2688）' },
      { kind: 'assistant', text: '背景にしました' },
    ]);
  });

  it('カードの回答の文は用途で変わる（LP は 2:1 かどうかを書かない）', () => {
    const wide = { file: 'image-3.jpg', width: 4000, height: 3000, bytes: 1000 };
    expect(uploadAnswer(wide, 'background')).toBe(
      '画像がアップロードされました（ファイル名 image-3.jpg、4000×3000）。横:縦が 2:1 ではないので、360 度背景にするとゆがみます。ゆがむことをユーザーに伝えて使うかを ask_user で確かめ、同意を得てから background の file に "image-3.jpg" を指定してください（同意の前は set_ar_config で使わない）。',
    );
    expect(uploadAnswer({ ...wide, width: 4001, height: 2000 }, 'background')).toContain(
      '2:1 ではない',
    );
    expect(uploadAnswer({ ...wide, width: 4000, height: 2000 }, 'background')).toContain(
      '2:1 なので',
    );
    expect(uploadAnswer(wide, 'lp')).toBe(
      '画像がアップロードされました（ファイル名 image-3.jpg、4000×3000）。この質問の用途に、file に "image-3.jpg" を指定して使ってください。押すと出る説明の写真なら、file ではなく info の photo に指定します。',
    );
  });

  describe('画像の主な色を伝える（image-colors.md の R1・R3）', () => {
    const image = {
      file: 'image-1.png',
      width: 4096,
      height: 4096,
      bytes: 5 * 1024 * 1024,
      colors: {
        main: [
          { color: '#FFFFFF', share: 70 },
          { color: '#D7263D', share: 30 },
        ],
        edge: '#FFFFFF',
      },
    };
    const main =
      '画像の主な色は、広い順に #FFFFFF（70%）・#D7263D（30%） です（画素から読み取った値。文字の縁や影の色も混ざります）。';
    const edge =
      'まわりは #FFFFFF で塗られていて透けていません。LP に置くとき、LP の背景がこれと違う色だと、四角い地が見えます。';

    it('LP のカードとチャット欄では、主な色と、まわりの色を伝える', () => {
      const { colors, ...plain } = image;
      expect(uploadAnswer(image, 'lp')).toBe(`${uploadAnswer(plain, 'lp')}${main}${edge}`);
      expect(uploadMessage(image)).toBe(`${uploadMessage(plain)}${main}${edge}`);
      const clear = { ...plain, colors: { main: colors.main } };
      expect(uploadAnswer(clear, 'lp')).toBe(`${uploadAnswer(plain, 'lp')}${main}`);
      expect(uploadMessage(clear)).toBe(`${uploadMessage(plain)}${main}`);
    });

    it('かざす画像のカードでは、主な色だけを伝える', () => {
      const answer = uploadAnswer(image, 'target');
      expect(answer).toContain(main);
      expect(answer).not.toContain('まわりは');
    });

    it('360 度背景のカードと、LP の上限を超える画像では伝えない', () => {
      expect(uploadAnswer(image, 'background')).not.toContain('主な色');
      expect(uploadMessage({ ...image, width: 8192 })).not.toContain('主な色');
      expect(uploadMessage({ ...image, bytes: image.bytes + 1 })).not.toContain('主な色');
    });
  });

  it('かざす画像のカードの回答は、かざす画像に使うよう伝え、模様が少なければ確かめさせる（R5）', () => {
    const image = { file: 'image-1.jpg', width: 1200, height: 1600, bytes: 1000 };
    const use =
      '画像がアップロードされました（ファイル名 image-1.jpg、1200×1600）。かざす画像として認識用のデータを作りました。set_image_tracking_config の target の file に "image-1.jpg" を指定してください。';
    expect(uploadAnswer({ ...image, target: { features: 200 } }, 'target')).toBe(use);
    const warning =
      'ただし、模様が少なく、認識しにくいかもしれません。このことをユーザーに伝え、別の画像にするか、このまま使ってスマホで確かめるかを ask_user で選んでもらってください（このまま使ってもよい）。';
    expect(uploadAnswer({ ...image, target: { features: 199 } }, 'target')).toBe(
      `${use}${warning}`,
    );
    expect(uploadAnswer(image, 'target')).toBe(`${use}${warning}`);
  });

  it('動画・声のカードからのアップロードは、長さと使い道を回答で伝え、吹き出しに長さを出す', async () => {
    const card: Question = {
      id: 'toolu_q',
      text: 'ポスターに重ねる動画を選んでください',
      options: [{ label: '動画を使わない', value: 'skip' }],
      multiple: false,
      allowText: false,
      image: true,
      purpose: 'video',
    };
    const base = questionedProject();
    base.pendingQuestion = card;
    base.timeline = [{ kind: 'question', question: card, answer: null }];
    const media = { file: 'video-1.mp4', kind: 'video', bytes: 30_000_000, seconds: 44.6 } as const;
    const { deps: d, calls } = deps([message([text('動画にしました')])]);
    const result = await runTurn(base, { kind: 'media', media, questionId: 'toolu_q' }, d);
    expect(calls[0]?.messages.at(-1)?.content).toEqual([
      { type: 'tool_result', tool_use_id: 'toolu_other', content: 'ok' },
      {
        type: 'tool_result',
        tool_use_id: 'toolu_q',
        content:
          '動画がアップロードされました（ファイル名 video-1.mp4、45 秒）。この質問の用途に、動画の部品か、グリーンバックのキャラクターの file に "video-1.mp4" を指定して使ってください。',
      },
    ]);
    expect(result.timeline).toEqual([
      { kind: 'question', question: card, answer: '動画をアップロードしました（45 秒）' },
      { kind: 'user', text: '動画をアップロードしました（45 秒）' },
      { kind: 'assistant', text: '動画にしました' },
    ]);
    const voice = { file: 'audio-1.mp3', kind: 'audio', bytes: 1000, seconds: 5 } as const;
    expect(mediaAnswer(voice)).toBe(
      '声がアップロードされました（ファイル名 audio-1.mp3、5 秒）。この質問の用途に、キャラクターの voice に "audio-1.mp3" を指定して使ってください。',
    );
    expect(mediaBubble(voice)).toBe('声をアップロードしました（5 秒）');
  });

  it('動画・声は、いま出ているアップロードのカードへの回答でなければ受け付けない', async () => {
    const media = { file: 'video-1.mp4', kind: 'video', bytes: 1, seconds: 1 } as const;
    const { deps: d } = deps([]);
    await expect(
      runTurn(questionedProject(), { kind: 'media', media, questionId: 'toolu_q' }, d),
    ).rejects.toThrow(new TurnInputError('この質問にはもう答えられません'));
  });

  it('set_image_tracking_config で画像トラッキングの設定を書き出す', async () => {
    const publish = vi.fn(async () => {});
    const { arType: _, ...input } = itConfig;
    const { deps: d, calls } = deps(
      [
        message([tool('toolu_c', 'set_image_tracking_config', input)], 'tool_use'),
        message([text('できました')]),
      ],
      publish,
    );
    const base = project({
      uploads: [
        { file: 'image-1.jpg', width: 1200, height: 1600, bytes: 1000, target: { features: 900 } },
      ],
      media: [{ file: 'video-1.mp4', kind: 'video', bytes: 1000, seconds: 30 }],
    });
    const result = await runTurn(
      base,
      { kind: 'text', text: 'リンク先は https://example.com/product です' },
      d,
    );
    expect(publish).toHaveBeenCalledWith(itConfig);
    expect(calls[1]?.messages.at(-1)?.content).toEqual([
      {
        type: 'tool_result',
        tool_use_id: 'toolu_c',
        content: '書き出しました（バージョン 1）。ユーザーの画面のプレビューが更新されました。',
      },
    ]);
    expect(result.config).toEqual(itConfig);
  });

  it('画像のカードでない質問・もう閉じた質問へのアップロードは受け付けない', async () => {
    const image = { file: 'image-2.png', width: 512, height: 512, bytes: 40_000 };
    const { deps: d } = deps([]);
    const error = new TurnInputError('この質問にはもう答えられません');
    await expect(
      runTurn(questionedProject(), { kind: 'upload', image, questionId: 'toolu_q' }, d),
    ).rejects.toThrow(error);
    await expect(
      runTurn(project(), { kind: 'upload', image, questionId: 'toolu_q' }, d),
    ).rejects.toThrow(error);
    const card = questionedProject();
    card.pendingQuestion = { ...(card.pendingQuestion as Question), image: true };
    await expect(
      runTurn(card, { kind: 'upload', image, questionId: 'toolu_old' }, d),
    ).rejects.toThrow(error);
  });

  it('設定を検証して書き出し、結果を返して続きの返答を受け取る', async () => {
    const publish = vi.fn(async () => {});
    const { deps: d, calls } = deps(
      [
        message([tool('toolu_c', 'set_ar_config', config)], 'tool_use'),
        message([text('できました')]),
      ],
      publish,
    );
    const result = await runTurn(project(), { kind: 'start' }, d);
    expect(publish).toHaveBeenCalledWith(config);
    expect(calls[1]?.messages.at(-1)).toEqual({
      role: 'user',
      content: [
        {
          type: 'tool_result',
          tool_use_id: 'toolu_c',
          content: '書き出しました（バージョン 1）。ユーザーの画面のプレビューが更新されました。',
        },
      ],
    });
    expect(result.config).toEqual(config);
    expect(result.title).toBe('夜の森');
    expect(result.publishedVersion).toBe(1);
    expect(result.timeline).toEqual([{ kind: 'assistant', text: 'できました', published: true }]);
    expect(result.history).toHaveLength(4);
  });

  it('プリセットと周囲の演出を省いた設定は、前の値を引き継いで書き出す（決定 121）', async () => {
    const snow = { type: 'snow' as const, colors: ['#FFFFFF'], amount: 'few' as const };
    const before: Ar360Config = {
      ...config,
      preset: 'treasureHunt',
      features: { ...config.features, ambient: snow },
    };
    const publish = vi.fn(async () => {});
    const renamed = { ...config, title: '冬まつり' };
    const { deps: d } = deps(
      [
        message([tool('toolu_c', 'set_ar_config', renamed)], 'tool_use'),
        message([text('できました')]),
      ],
      publish,
    );
    const result = await runTurn(project({ config: before }), { kind: 'text', text: '直して' }, d);
    const expected = { ...before, title: '冬まつり' };
    expect(publish).toHaveBeenCalledWith(expected);
    expect(result.config).toEqual(expected);
    // 引き継いだことを Claude に伝える
    expect(JSON.stringify(result.history)).toContain(
      'ユーザーの画面のプレビューが更新されました。preset（treasureHunt）と features.ambient（snow）は書かれていなかったので、前の値を残しました。',
    );
  });

  it('書き出した回は、その回の最後の発言にだけ印を付ける（前の回の発言には付けない）', async () => {
    const { deps: d } = deps([
      message([text('作ります'), tool('toolu_c', 'set_ar_config', config)], 'tool_use'),
      message([text('できました'), ask('toolu_q2')], 'tool_use'),
    ]);
    const before = project({ timeline: [{ kind: 'assistant', text: '前の回' }] });
    const result = await runTurn(before, { kind: 'text', text: '作って' }, d);
    expect(result.timeline).toEqual([
      { kind: 'assistant', text: '前の回' },
      { kind: 'user', text: '作って' },
      { kind: 'assistant', text: '作ります' },
      { kind: 'assistant', text: 'できました' },
      {
        kind: 'question',
        question: expect.objectContaining({ id: 'toolu_q2' }),
        answer: null,
        published: true,
      },
    ]);
  });

  it('書き出さなかった回・すでに書き出し済みで始まった回（手の編集）は印を付けない', async () => {
    const { deps: d } = deps([message([text('了解')])]);
    const result = await runTurn(project({ publishedVersion: 3 }), { kind: 'start' }, d);
    expect(result.timeline).toEqual([{ kind: 'assistant', text: '了解' }]);
  });

  it.each([
    ['断られた', () => message([text('やめます')], 'refusal')],
    ['途中で切れた', () => message([text('途中')], 'max_tokens')],
    ['設定の誤りが上限を超えた', null],
  ] as const)('書き出した後に%s回は印を付けない', async (_label, last) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const bad = (id: string) =>
      message([tool(id, 'set_ar_config', { layout: { type: 'ring', distance: 0 } })], 'tool_use');
    const tail = last === null ? ['1', '2', '3', '4', '5'].map(bad) : [last()];
    const { deps: d } = deps([
      message([text('作ります'), tool('toolu_c', 'set_ar_config', config)], 'tool_use'),
      ...tail,
    ]);
    const result = await runTurn(project(), { kind: 'start' }, d);
    expect(result.publishedVersion).toBe(1);
    expect(result.timeline.some((item) => 'published' in item)).toBe(false);
  });

  it('書き出した後に時間を過ぎた回は印を付けない', async () => {
    const publish = vi.fn(() => new Promise<void>((resolve) => setTimeout(resolve, 60)));
    const { deps: d } = deps(
      [message([text('作ります'), tool('c', 'set_ar_config', config)], 'tool_use')],
      publish,
    );
    const result = await runTurn(project(), { kind: 'start' }, { ...d, turnTimeoutMs: 30 });
    expect(result.publishedVersion).toBe(1);
    expect(result.timeline).toEqual([
      { kind: 'assistant', text: '作ります' },
      { kind: 'error', text: MESSAGES.failed },
    ]);
  });

  it('手で編集しただけの回（AI は書き出さない）は印を付けない', async () => {
    const { deps: d } = deps([message([text('受け取りました')])]);
    const edit = { kind: 'edit', target: 'lp', before: config, config, version: 2 } as const;
    const result = await runTurn(project({ config, publishedVersion: 2 }), edit, d);
    expect(result.publishedVersion).toBe(2);
    expect(result.timeline).toEqual([
      { kind: 'user', text: 'LP を手で編集しました' },
      { kind: 'assistant', text: '受け取りました' },
    ]);
  });

  it('手で編集した回でも、AI がその回の中で書き出し直したら印を付ける', async () => {
    const { deps: d } = deps([
      message([tool('c', 'set_ar_config', config)], 'tool_use'),
      message([text('色を整えました')]),
    ]);
    const edit = { kind: 'edit', target: 'scene', before: config, config, version: 1 } as const;
    const result = await runTurn(project({ config, publishedVersion: 1 }), edit, d);
    expect(result.publishedVersion).toBe(2);
    expect(result.timeline.at(-1)).toEqual({
      kind: 'assistant',
      text: '色を整えました',
      published: true,
      // 手で直した分は含めない（確定した設定と比べる）
      changes: [],
    });
  });

  it('書き出し直した回は、回の前と最後の書き出しを比べて変わった所を残す', async () => {
    const [first, ...rest] = config.objects;
    const colored = (color: string) => ({ ...config, objects: [{ ...first, color }, ...rest] });
    const { deps: d } = deps([
      message([tool('a', 'set_ar_config', { ...colored('#010101'), title: '途中' })], 'tool_use'),
      message([tool('b', 'set_ar_config', colored('#020202'))], 'tool_use'),
      message([text('色を変えました')]),
    ]);
    const before = project({ config: config, publishedVersion: 1 });
    const result = await runTurn(before, { kind: 'text', text: '色を変えて' }, d);
    expect(result.timeline.at(-1)).toEqual({
      kind: 'assistant',
      text: '色を変えました',
      published: true,
      changes: ['物の色（1 個）'],
    });
  });

  it('前の回が失敗していたら、書き出し直しても変わった所を残さない', async () => {
    const { deps: d } = deps([
      message([tool('a', 'set_ar_config', { ...config, title: '別' })], 'tool_use'),
      message([text('できました')]),
    ]);
    const failed = project({ config: config, publishedVersion: 1, needsRetry: true });
    const result = await runTurn(failed, { kind: 'text', text: 'もう一度' }, d);
    expect(result.timeline.at(-1)).toStrictEqual({
      kind: 'assistant',
      text: 'できました',
      published: true,
    });
  });

  it('書き出した後に断られ、次の回で同じ設定を書き出しても、変わっていないとは伝えない', async () => {
    const changed = { ...config, title: '別' };
    const { deps: d } = deps([
      message([tool('a', 'set_ar_config', changed)], 'tool_use'),
      message([text('できません')], 'refusal'),
      message([tool('b', 'set_ar_config', changed)], 'tool_use'),
      message([text('できました')]),
      message([tool('c', 'set_ar_config', { ...changed, description: '説明' })], 'tool_use'),
      message([text('説明を足しました')]),
    ]);
    const before = project({ config, publishedVersion: 1 });
    const refused = await runTurn(before, { kind: 'text', text: '変えて' }, d);
    expect(refused.config?.title).toBe('別');
    const again = await runTurn(refused, { kind: 'text', text: 'もう一度' }, d);
    expect(again.timeline.at(-1)).toStrictEqual({
      kind: 'assistant',
      text: 'できました',
      published: true,
    });
    // 一度伝えた後は、また比べる
    const next = await runTurn(again, { kind: 'text', text: '説明も' }, d);
    expect(next.timeline.at(-1)).toMatchObject({ changes: ['ページの説明'] });
  });

  it('手の編集・前の内容に戻した後の書き出し直しは、確定した・戻した内容と比べる', async () => {
    const mine = { ...config, title: '手で直した' };
    const turn = async (input: Parameters<typeof runTurn>[1]) => {
      const { deps: d } = deps([
        message([tool('a', 'set_ar_config', { ...mine, description: '説明' })], 'tool_use'),
        message([text('整えました')]),
      ]);
      const result = await runTurn(project({ config: mine, publishedVersion: 2 }), input, d);
      return result.timeline.at(-1);
    };
    const common = { before: config, config: mine, version: 2 };
    expect(await turn({ kind: 'edit', target: 'lp', ...common })).toMatchObject({
      changes: ['ページの説明'],
    });
    expect(await turn({ kind: 'restore', from: 1, ...common })).toMatchObject({
      changes: ['ページの説明'],
    });
  });

  it('書き出し直して質問で終わった回は、質問に変わった所を残し、答えた後も残る', async () => {
    const { deps: d } = deps([
      message(
        [text('変えました'), tool('a', 'set_ar_config', { ...config, title: '別' })],
        'tool_use',
      ),
      message([ask('toolu_q')], 'tool_use'),
      message([text('分かりました')]),
    ]);
    const before = project({ config, publishedVersion: 1 });
    const asked = await runTurn(before, { kind: 'text', text: '変えて' }, d);
    expect(asked.timeline.at(-1)).toMatchObject({ kind: 'question', changes: ['タイトル'] });
    expect(asked.timeline.at(-2)).toStrictEqual({ kind: 'assistant', text: '変えました' });
    const moved = await runTurn(asked, { kind: 'text', text: '先に進めて' }, d);
    expect(moved.timeline.filter((item) => 'changes' in item)).toEqual([
      expect.objectContaining({ kind: 'question', changes: ['タイトル'] }),
    ]);
  });

  it('書き出した後に失敗して終わった回は印を付けない', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { deps: d } = deps([
      message([text('作ります'), tool('toolu_c', 'set_ar_config', config)], 'tool_use'),
      new Error('500'),
    ]);
    const result = await runTurn(project(), { kind: 'start' }, d);
    expect(result.publishedVersion).toBe(1);
    expect(result.timeline).toEqual([
      { kind: 'assistant', text: '作ります' },
      { kind: 'error', text: MESSAGES.failed },
    ]);
  });

  describe('残りはお任せで仕上げる（chat-leave-rest.md）', () => {
    const question: Question = {
      id: 'toolu_q',
      text: '時間帯は？',
      options: [{ label: '夜', value: 'night' }],
      multiple: false,
      allowText: true,
      image: false,
    };
    const asked = project({
      config,
      publishedVersion: 1,
      history: [
        { role: 'user', content: [{ type: 'text', text: 'はじめ' }] },
        { role: 'assistant', content: [ask('toolu_q') as never] },
      ],
      pendingQuestion: question,
      pendingToolUseId: 'toolu_q',
      timeline: [{ kind: 'question', question, answer: null }],
    });
    const finish: TurnInput = {
      kind: 'answer',
      questionId: 'toolu_q',
      choices: ['night'],
      text: '',
      finish: true,
    };

    it('答えと指示を Claude に渡し、質問は断って、書き出しと文で終わる（R3〜R5）', async () => {
      const { deps: d, calls } = deps([
        message([tool('toolu_1', 'set_ar_config', config), ask('toolu_2')], 'tool_use'),
        message([text('仕上げました')]),
      ]);
      const result = await runTurn(asked, finish, d);
      const shown = `夜\n${FINISH_TEXT}`;
      expect(result.history[2]?.content).toEqual([
        { type: 'tool_result', tool_use_id: 'toolu_q', content: shown + FINISH_NOTE },
      ]);
      expect(calls[1]?.messages[4]?.content).toContainEqual({
        type: 'tool_result',
        tool_use_id: 'toolu_2',
        is_error: true,
        content: NO_MORE_QUESTIONS,
      });
      expect(result.pendingQuestion).toBeNull();
      expect(result.publishedVersion).toBe(2);
      expect(result.timeline).toMatchObject([
        { kind: 'question', answer: shown },
        { kind: 'user', text: shown },
        { kind: 'assistant', text: '仕上げました', published: true },
      ]);
    });

    it('失敗して再送しても質問は断り、次に送った後の質問は出す（R5）', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const failed = await runTurn(asked, finish, deps([new Error('500')]).deps);
      expect(failed.needsRetry).toBe(true);
      const { deps: d } = deps([
        message([ask('toolu_2')], 'tool_use'),
        message([text('できました')]),
      ]);
      const retried = await runTurn(failed, { kind: 'retry' }, d);
      expect(retried.pendingQuestion).toBeNull();
      const { deps: next } = deps([message([ask('toolu_3')], 'tool_use')]);
      const result = await runTurn(retried, { kind: 'text', text: '色を変えたい' }, next);
      expect(result.pendingQuestion?.id).toBe('toolu_3');
    });

    const image = { file: 'image-1.jpg', width: 4096, height: 2048, bytes: 1_000_000 };
    it.each<[string, TurnInput]>([
      ['文', { kind: 'text', text: '色を変えたい' }],
      ['画像の添付', { kind: 'upload', image, questionId: null }],
      ['編集の確定', { kind: 'edit', target: 'lp', before: config, config, version: 2 }],
      ['前の内容に戻す', { kind: 'restore', from: 1, before: config, config, version: 2 }],
    ])('失敗した後に再送せず %s を送れば、質問は出る（R5）', async (_name, input) => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const failed = await runTurn(asked, finish, deps([new Error('500')]).deps);
      const { deps: d } = deps([message([ask('toolu_3')], 'tool_use')]);
      expect((await runTurn(failed, input, d)).pendingQuestion?.id).toBe('toolu_3');
    });

    const closing =
      '残りの質問はここまでにしました。変えたいところがあれば、いつでも教えてください。';
    const thinkingOnly = { type: 'thinking', thinking: '', signature: 's' } as BetaContentBlock;
    it.each([
      ['前置きの文と質問だけ', [text('最後に確認です'), ask('toolu_2')], [], 1],
      ['質問だけ', [ask('toolu_2')], [], 1],
      ['質問だけ（後の返答は思考だけ）', [ask('toolu_2')], [thinkingOnly], 1],
      ['書き出しと質問', [tool('toolu_1', 'set_ar_config', config), ask('toolu_2')], [], 2],
    ])(
      '%s の後に何も言わずに終わったら、締めの文で終える（決定 8）',
      async (_name, first, last, version) => {
        const { deps: d } = deps([message(first, 'tool_use'), message(last)]);
        const result = await runTurn(asked, finish, d);
        expect(result.needsRetry).toBe(false);
        expect(result.publishedVersion).toBe(version);
        expect(result.timeline.at(-1)).toMatchObject({ kind: 'assistant', text: closing });
        // 中身の無い返答は残さず、断ったツールの結果で終わる（次の発言はそこにまとめて送る）
        expect(result.history.at(-1)?.role).toBe('user');
        expect(result.history).toHaveLength(5);
      },
    );

    it('断った後の文が英語だけで隠れたときも、締めの文を出す（決定 8）', async () => {
      const { deps: d } = deps([
        message([text('最後に確認です'), ask('toolu_2')], 'tool_use'),
        message([text('Done.')]),
      ]);
      const result = await runTurn(asked, finish, d);
      expect(result.timeline.at(-1)).toMatchObject({ kind: 'assistant', text: closing });
      expect(result.history.at(-1)?.role).toBe('assistant');
    });

    const broken = { ...config, layout: { type: 'ring', distance: 0 } };
    it.each([
      ['書き出しに', [broken]],
      ['書き出した後の直しに', [config, broken]],
    ])(
      '%s失敗したまま何も言わずに終わったら、再送できるようにする（決定 8）',
      async (_name, writes) => {
        const tools = writes.map((input, i) => tool(`toolu_w${i}`, 'set_ar_config', input));
        const { deps: d } = deps([
          message([text('作ります'), ...tools, ask('toolu_2')], 'tool_use'),
          message([]),
        ]);
        const result = await runTurn(asked, finish, d);
        expect(result.needsRetry).toBe(true);
        expect(result.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.failed });
      },
    );

    it('質問ばかりを続けたら上限で打ち切り、再送できるようにする', async () => {
      const asks = Array.from({ length: 10 }, (_, i) =>
        message([ask(`toolu_${i + 10}`)], 'tool_use'),
      );
      const { deps: d, calls } = deps(asks);
      const result = await runTurn(asked, finish, d);
      expect(calls).toHaveLength(10);
      expect(result.pendingQuestion).toBeNull();
      expect(result.needsRetry).toBe(true);
      expect(result.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.failed });
    });

    it('書き出す前なら形の誤りで断る（R6）', async () => {
      await expect(
        runTurn({ ...asked, config: null, publishedVersion: 0 }, finish, deps([]).deps),
      ).rejects.toThrow('回答の形が正しくありません');
    });
  });

  it('設定と質問が同じ返答にあれば、設定の結果は回答と一緒に返すため保留する', async () => {
    const { deps: d } = deps([
      message([tool('toolu_c', 'set_ar_config', config), ask('toolu_a')], 'tool_use'),
    ]);
    const result = await runTurn(project(), { kind: 'start' }, d);
    expect(result.pendingToolUseId).toBe('toolu_a');
    expect(result.pendingToolResults).toEqual([
      {
        type: 'tool_result',
        tool_use_id: 'toolu_c',
        content: '書き出しました（バージョン 1）。ユーザーの画面のプレビューが更新されました。',
      },
    ]);
    expect(result.history).toHaveLength(2);
  });

  it('読みにくい LP の色を書き出した返答の質問は出さず、結果を先に読ませる（chat-lp-readable.md の R9）', async () => {
    const background = { type: 'solid', color: '#FFFFFF' } as const;
    const pale = { ...config, lp: { ...config.lp, background, textColor: '#FFE45C' } };
    const { deps: d, calls } = deps([
      message([tool('toolu_1', 'set_ar_config', pale), ask('toolu_2')], 'tool_use'),
      message([tool('toolu_3', 'set_ar_config', config), ask('toolu_4')], 'tool_use'),
    ]);
    const result = await runTurn(project(), { kind: 'start' }, d);
    // calls の messages は会話の配列そのもので後から伸びるので、位置で見る
    expect(calls[1]?.messages[2]?.content).toEqual([
      {
        type: 'tool_result',
        tool_use_id: 'toolu_1',
        content: expect.stringContaining('LP の文字と背景の明るさが近く'),
      },
      { type: 'tool_result', tool_use_id: 'toolu_2', is_error: true, content: READ_COLOR_FIRST },
    ]);
    expect(result.config).toEqual(config);
    expect(result.pendingToolUseId).toBe('toolu_4');
    expect(result.timeline.filter((item) => item.kind === 'question')).toHaveLength(1);
  });

  it('書き出しに失敗した返答の質問は出さず、結果を読んだ次の返答の質問は出す（lp-step-icons.md の R8）', async () => {
    const broken = { ...config, layout: { type: 'ring', distance: 0 } };
    const { deps: d, calls } = deps([
      message([tool('toolu_1', 'set_ar_config', broken), ask('toolu_2')], 'tool_use'),
      message([ask('toolu_3')], 'tool_use'),
    ]);
    const result = await runTurn(project(), { kind: 'start' }, d);
    expect(calls[1]?.messages[2]?.content).toEqual([
      expect.objectContaining({ tool_use_id: 'toolu_1', is_error: true }),
      { type: 'tool_result', tool_use_id: 'toolu_2', is_error: true, content: READ_FAILURE_FIRST },
    ]);
    expect(result.pendingToolUseId).toBe('toolu_3');
    expect(result.timeline.filter((item) => item.kind === 'question')).toHaveLength(1);
  });

  it('書き出しの失敗で質問を断った後、直さず何も書かずに終わったら失敗にし、文があれば終える（lp-step-icons.md の R8）', async () => {
    const broken = { ...config, layout: { type: 'ring', distance: 0 } };
    const first = message(
      [text('赤に変えました'), tool('toolu_1', 'set_ar_config', broken), ask('toolu_2')],
      'tool_use',
    );
    const silent = await runTurn(project(), { kind: 'start' }, deps([first, message([])]).deps);
    expect(silent.needsRetry).toBe(true);
    expect(silent.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.failed });
    const said = message([text('変えられませんでした')]);
    const told = await runTurn(project(), { kind: 'start' }, deps([first, said]).deps);
    expect(told.needsRetry).toBe(false);
    expect(told.timeline.at(-1)).toMatchObject({ kind: 'assistant', text: '変えられませんでした' });
    const again = message([text('直します'), tool('toolu_3', 'set_ar_config', broken)], 'tool_use');
    const stuck = await runTurn(
      project(),
      { kind: 'start' },
      deps([first, again, message([])]).deps,
    );
    expect(stuck.needsRetry).toBe(true);
    expect(stuck.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.failed });
  });

  it('カウントダウンの日時を決めた返答の質問は出さず、確かめた次の返答の質問は出す（lp-countdown.md の R8）', async () => {
    const countdown = {
      type: 'countdown',
      label: '開催まで',
      at: '2026-12-31T18:00',
      done: '開催中',
    };
    const dated = { ...config, lp: { ...config.lp, blocks: [...config.lp.blocks, countdown] } };
    const { deps: d, calls } = deps([
      message([tool('toolu_1', 'set_ar_config', dated), ask('toolu_2')], 'tool_use'),
      message([ask('toolu_3')], 'tool_use'),
    ]);
    const result = await runTurn(project(), { kind: 'start' }, d);
    expect(calls[1]?.messages[2]?.content).toEqual([
      {
        type: 'tool_result',
        tool_use_id: 'toolu_1',
        content: expect.stringContaining('カウントダウン「開催まで」の日時は 2026年12月31日 18:00'),
      },
      {
        type: 'tool_result',
        tool_use_id: 'toolu_2',
        is_error: true,
        content: READ_COUNTDOWN_FIRST,
      },
    ]);
    expect(result.pendingToolUseId).toBe('toolu_3');
    expect(result.timeline.filter((item) => item.kind === 'question')).toHaveLength(1);
  });

  describe('1 つの返答で書き出しを 2 回してから質問したとき（chat-lp-readable.md の R9）', () => {
    const background = { type: 'solid', color: '#FFFFFF' } as const;
    const pale = { ...config, lp: { ...config.lp, background, textColor: '#FFE45C' } };
    const both = {
      ...pale,
      lp: { ...pale.lp, buttonColor: '#1A1A2E', buttonTextColor: '#333333' },
    };
    const run = async (first: unknown, second: unknown) => {
      const sets = [tool('t1', 'set_ar_config', first), tool('t2', 'set_ar_config', second)];
      const { deps: d } = deps([
        message([...sets, ask('t3')], 'tool_use'),
        message([text('直します')]),
      ]);
      return runTurn(project(), { kind: 'start' }, d);
    };

    it.each([
      ['色を変えずに題名だけを変えた', pale, { ...pale, title: '朝の森' }],
      ['2 回目が誤りで失敗した', pale, { ...pale, layout: { type: 'ring', distance: 0 } }],
      ['ボタンだけを直した', both, pale],
    ])('%s なら、まだ読みにくいので質問を出さない', async (_name, first, second) => {
      expect((await run(first, second)).pendingQuestion).toBeNull();
    });

    it('読める色に直していれば、質問を出す', async () => {
      expect((await run(both, config)).pendingToolUseId).toBe('t3');
    });

    it('前の回から読みにくいままの色（ユーザーが承知した色）なら、題名だけの書き出しの後の質問を出す', async () => {
      const { deps: d, calls } = deps([
        message([tool('t1', 'set_ar_config', { ...pale, title: '朝の森' }), ask('t2')], 'tool_use'),
      ]);
      const before = project({ config: pale, publishedVersion: 1 });
      const result = await runTurn(before, { kind: 'text', text: '題名を変えて' }, d);
      expect(calls).toHaveLength(1);
      expect(result.pendingToolUseId).toBe('t2');
      expect(JSON.stringify(result.pendingToolResults)).not.toContain('読みにくく');
    });

    it('結果を読んだ次の返答なら、色を変えなくても質問を出す', async () => {
      const { deps: d } = deps([
        message([tool('t1', 'set_ar_config', pale), ask('t2')], 'tool_use'),
        message([ask('t3')], 'tool_use'),
      ]);
      expect((await runTurn(project(), { kind: 'start' }, d)).pendingToolUseId).toBe('t3');
    });

    it('質問を先に出していたら、書き出しの後の 2 つ目の質問は「1 つだけ」で断る', async () => {
      const { deps: d } = deps([
        message([ask('t1'), tool('t2', 'set_ar_config', pale), ask('t3')], 'tool_use'),
      ]);
      const result = await runTurn(project(), { kind: 'start' }, d);
      expect(result.pendingToolUseId).toBe('t1');
      expect(result.pendingToolResults.at(-1)).toMatchObject({
        tool_use_id: 't3',
        content: '1 回の返答で出せる質問は 1 つだけです。',
      });
    });
  });

  it('検証エラーは内容を返して直させる', async () => {
    const publish = vi.fn(async () => {});
    const { deps: d, calls } = deps(
      [
        message(
          [tool('toolu_c', 'set_ar_config', { ...config, layout: { type: 'ring', distance: 25 } })],
          'tool_use',
        ),
        message([text('直しました')]),
      ],
      publish,
    );
    const result = await runTurn(project(), { kind: 'start' }, d);
    expect(publish).not.toHaveBeenCalled();
    expect(calls[1]?.messages.at(-1)?.content).toEqual([
      {
        type: 'tool_result',
        tool_use_id: 'toolu_c',
        content: '設定に誤りがあります:\nlayout.distance: 20 以下にしてください',
        is_error: true,
      },
    ]);
    expect(result.publishedVersion).toBe(0);
    expect(result.needsRetry).toBe(false);
  });

  it('画像の背景は、設定で指した画像で書き出す（後からアップロードした画像に変えない）', async () => {
    const publish = vi.fn(async () => {});
    const chosen = { ...config, background: { type: 'image', file: 'image-1.jpg' } };
    const { deps: d } = deps(
      [message([tool('toolu_c', 'set_ar_config', chosen)], 'tool_use'), message([text('はい')])],
      publish,
    );
    const base = project({
      uploads: [
        { file: 'image-1.jpg', width: 4096, height: 2048, bytes: 1_000_000 },
        { file: 'image-2.png', width: 4096, height: 2048, bytes: 1_000_000 },
      ],
    });
    const result = await runTurn(base, { kind: 'start' }, d);
    expect(publish).toHaveBeenCalledWith(chosen);
    expect(result.config).toEqual(chosen);
  });

  it('アップロードされていない画像を指した設定は書き出さず、誤りとして返す', async () => {
    const publish = vi.fn(async () => {});
    const { deps: d, calls } = deps(
      [message([tool('toolu_c', 'set_ar_config', config)], 'tool_use'), message([text('了解')])],
      publish,
    );
    const result = await runTurn(project({ uploads: [] }), { kind: 'start' }, d);
    expect(publish).not.toHaveBeenCalled();
    expect(calls[1]?.messages.at(-1)?.content).toEqual([
      {
        type: 'tool_result',
        tool_use_id: 'toolu_c',
        content: '設定に誤りがあります:\n背景の画像 image-1.jpg はアップロードされていません',
        is_error: true,
      },
    ]);
    expect(result.config).toBeNull();
  });

  it('LP の画像も、アップロード済みで LP の上限に収まっているかを確かめる', async () => {
    const withLogo = {
      ...config,
      lp: {
        ...config.lp,
        blocks: [
          { type: 'logo', file: 'image-2.png', alt: '' },
          { type: 'image', file: 'image-3.jpg', width: 'full', rounded: false, alt: '' },
          ...config.lp.blocks,
        ],
      },
    };
    const { deps: d, calls } = deps([
      message([tool('toolu_c', 'set_ar_config', withLogo)], 'tool_use'),
      message([text('了解')]),
    ]);
    const base = project({
      uploads: [
        { file: 'image-1.jpg', width: 4096, height: 2048, bytes: 1_000_000 },
        { file: 'image-2.png', width: 8192, height: 4096, bytes: 1_000_000 },
      ],
    });
    const result = await runTurn(base, { kind: 'start' }, d);
    expect(calls[1]?.messages.at(-1)?.content).toEqual([
      {
        type: 'tool_result',
        tool_use_id: 'toolu_c',
        content:
          '設定に誤りがあります:\nLP の画像 image-2.png は 5 MB 以下・4096×4096 画素以下にしてください（この画像は 8192×4096・1.0 MB）\nLP の画像 image-3.jpg はアップロードされていません',
        is_error: true,
      },
    ]);
    expect(result.config).toBeNull();
  });

  it('用意した景色の背景はアップロードがあってもそのまま書き出す', async () => {
    const publish = vi.fn(async () => {});
    const scenery = {
      ...config,
      background: { type: 'scene', scene: 'magic-forest' },
    };
    const { deps: d } = deps(
      [message([tool('c', 'set_ar_config', scenery)], 'tool_use'), message([text('はい')])],
      publish,
    );
    const base = project({
      uploads: [{ file: 'image-1.png', width: 2, height: 1, bytes: 1_000_000 }],
    });
    await runTurn(base, { kind: 'start' }, d);
    expect(publish).toHaveBeenCalledWith(scenery);
  });

  it('書き出しの失敗もエラーとして返す', async () => {
    const publish = vi.fn(async () => {
      throw new Error('360 度画像がまだアップロードされていません');
    });
    const { deps: d, calls } = deps(
      [message([tool('toolu_c', 'set_ar_config', config)], 'tool_use'), message([text('了解')])],
      publish,
    );
    const result = await runTurn(project(), { kind: 'start' }, d);
    expect(calls[1]?.messages.at(-1)?.content).toEqual([
      {
        type: 'tool_result',
        tool_use_id: 'toolu_c',
        content: '書き出せませんでした: 360 度画像がまだアップロードされていません',
        is_error: true,
      },
    ]);
    expect(result.config).toBeNull();
  });

  it('Error 以外の失敗もそのまま文字にする', async () => {
    const publish = vi.fn(async () => {
      throw 'disk';
    });
    const { deps: d, calls } = deps(
      [message([tool('toolu_c', 'set_ar_config', config)], 'tool_use'), message([text('了解')])],
      publish,
    );
    await runTurn(project(), { kind: 'start' }, d);
    expect(calls[1]?.messages.at(-1)?.content).toMatchObject([
      { content: '書き出せませんでした: disk' },
    ]);
  });

  it(`検証エラーは ${4} 回まで直させ、5 回目で諦める`, async () => {
    const bad = (id: string) =>
      message([tool(id, 'set_ar_config', { layout: { type: 'ring', distance: 0 } })], 'tool_use');
    const four = deps([bad('1'), bad('2'), bad('3'), bad('4'), message([text('直しました')])]);
    const ok = await runTurn(project(), { kind: 'start' }, four.deps);
    expect(ok.needsRetry).toBe(false);
    expect(four.calls).toHaveLength(5);

    const five = deps([bad('1'), bad('2'), bad('3'), bad('4'), bad('5')]);
    const failed = await runTurn(project(), { kind: 'start' }, five.deps);
    expect(five.calls).toHaveLength(5);
    expect(failed.needsRetry).toBe(true);
    expect(failed.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.config });
    expect(MESSAGES.config).toBe('AR の設定を作れませんでした。もう一度送ってください');
    expect(failed.history.at(-1)?.role).toBe('user');
  });

  it('書き出しの失敗は設定の誤りとして数え、知らないツールは数えない', async () => {
    const publish = vi.fn(async () => {
      throw new Error('disk');
    });
    const good = (id: string) => message([tool(id, 'set_ar_config', config)], 'tool_use');
    const failing = deps([good('1'), good('2'), good('3'), good('4'), good('5')], publish);
    const failed = await runTurn(project(), { kind: 'start' }, failing.deps);
    expect(failed.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.config });

    // アップロードされていない画像を指したのも、設定の誤りとして数える
    const missing = deps([good('1'), good('2'), good('3'), good('4'), good('5')]);
    const noImage = await runTurn(project({ uploads: [] }), { kind: 'start' }, missing.deps);
    expect(noImage.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.config });

    const unknown = (id: string) => message([tool(id, 'paint', {})], 'tool_use');
    const many = deps([
      unknown('1'),
      unknown('2'),
      unknown('3'),
      unknown('4'),
      unknown('5'),
      message([text('了解')]),
    ]);
    const ok = await runTurn(project(), { kind: 'start' }, many.deps);
    expect(ok.needsRetry).toBe(false);
    expect(many.calls).toHaveLength(6);
  });

  it('ask_user の questions からまとめた質問を出し、形の誤り（1 個・見出しの重複）は出し直させる', async () => {
    const part = (label: string) => ({
      label,
      text: `${label}は？`,
      options: [],
      multiple: false,
      allowText: true,
    });
    const head = { text: '土台を教えてください', options: [], multiple: false, allowText: false };
    const { deps: d, calls } = deps([
      message([tool('t1', 'ask_user', { ...head, questions: [part('用途')] })], 'tool_use'),
      message([tool('t2', 'ask_user', { ...head, questions: [part('a'), part('a')] })], 'tool_use'),
      message(
        [tool('t3', 'ask_user', { ...head, questions: [part('用途'), part('機能')] })],
        'tool_use',
      ),
    ]);
    const result = await runTurn(project(), { kind: 'start' }, d);
    for (const [call, id] of [
      [calls[1], 't1'],
      [calls[2], 't2'],
    ] as const) {
      expect(call?.messages.at(-1)?.content).toEqual([
        { type: 'tool_result', tool_use_id: id, is_error: true, content: BAD_QUESTION },
      ]);
    }
    const question = {
      id: 't3',
      ...head,
      image: false,
      parts: [part('用途'), part('機能')],
    };
    expect(result.pendingQuestion).toEqual(question);
    expect(result.pendingToolUseId).toBe('t3');
    expect(result.timeline).toEqual([{ kind: 'question', question, answer: null }]);
  });

  it('形の崩れた質問・2 つ目の質問・知らないツールはエラーとして返す', async () => {
    const { deps: d, calls } = deps([
      message([tool('t1', 'ask_user', { text: '' }), tool('t2', 'paint', {})], 'tool_use'),
      message([ask('t3'), ask('t4')], 'tool_use'),
    ]);
    const result = await runTurn(project(), { kind: 'start' }, d);
    expect(calls[1]?.messages.at(-1)?.content).toEqual([
      {
        type: 'tool_result',
        tool_use_id: 't1',
        is_error: true,
        content:
          '質問の形が正しくありません。text は 1〜200 文字、選択肢は 8 個まで（label と value は各 1〜40 文字。value は重ねない。colors は #RRGGBB を 1〜5 色で、付けた質問と、value が look-・season-・partseason- で始まる質問の文と label には色コードを書かない。value が shape-・particle-・pattern-・frame-・sound-・tapsound-・layout-・season-・partseason-・lpblock-・lphead-・lpgo-・tapburst-・tapfall-・foundlight-・motion-・entrance-・appear-・look-・preset- のどれかで始まる質問の文と label には、その前置きを書かない。value が look-・particle-・pattern-・frame-・sound-・tapsound-・layout-・season-・partseason-・lphead-・lpgo-・tapburst-・tapfall-・foundlight-・motion-・entrance-・appear- で始まる選択肢を出すときは multiple を false にし、look-・pattern-・frame-・sound-・tapsound-・layout-・season-・partseason-・lpblock-・lphead-・lpgo-・tapburst-・tapfall-・foundlight-・motion-・entrance-・appear- の選択肢には colors を付けず、season- と partseason-、lphead- と lpgo-、tapburst- と tapfall- は 1 つの質問に混ぜない）、選択肢か自由記述のどちらかが必要です。questions を使うときは 2〜4 個、見出しは 1〜20 文字で重ならないようにし、text の側には選択肢・複数選択・自由記述・画像を付けません。アップロードのカード（image: true）には purpose（lp・background・target・video・audio のどれか）が必要です。',
      },
      {
        type: 'tool_result',
        tool_use_id: 't2',
        content: '知らないツールです: paint',
        is_error: true,
      },
    ]);
    expect(result.pendingQuestion?.id).toBe('t3');
    expect(result.pendingToolResults).toEqual([
      {
        type: 'tool_result',
        tool_use_id: 't4',
        is_error: true,
        content: '1 回の返答で出せる質問は 1 つだけです。',
      },
    ]);
    expect(result.timeline.filter((t) => t.kind === 'question')).toHaveLength(1);
  });

  it('認証情報が無い・認証に失敗したときは設定方法を伝え、再送できるようにする', async () => {
    for (const error of [
      new CredentialsError('none'),
      new AuthenticationError(401, undefined, 'bad', new Headers()),
    ]) {
      const { deps: d } = deps([error]);
      const result = await runTurn(project(), { kind: 'start' }, d);
      expect(result.timeline).toEqual([{ kind: 'error', text: MESSAGES.credentials }]);
      expect(result.needsRetry).toBe(true);
      expect(result.history).toEqual([
        { role: 'user', content: [{ type: 'text', text: START_MESSAGE }] },
      ]);
    }
    expect(MESSAGES.credentials).toBe(
      'Claude API の認証情報が設定されていません。`ant auth login` を実行するか `.env.local` に `ANTHROPIC_API_KEY` を設定してください',
    );
  });

  it('その他の失敗は再送を促す', async () => {
    const { deps: d } = deps([new InternalServerError(500, undefined, 'x', new Headers())]);
    const result = await runTurn(project(), { kind: 'start' }, d);
    expect(result.timeline).toEqual([{ kind: 'error', text: MESSAGES.failed }]);
    expect(MESSAGES.failed).toBe('Claude からの返答を受け取れませんでした。もう一度送ってください');
    expect(result.needsRetry).toBe(true);
  });

  it('再送は会話をそのまま送り直す。やり直すものが無ければ受け付けない', async () => {
    const failed = project({
      history: [{ role: 'user', content: [{ type: 'text', text: START_MESSAGE }] }],
      needsRetry: true,
    });
    const { deps: d, calls } = deps([message([text('こんにちは')])]);
    const result = await runTurn(failed, { kind: 'retry' }, d);
    expect(calls[0]?.messages).toEqual(failed.history);
    expect(result.needsRetry).toBe(false);
    await expect(runTurn(project(), { kind: 'retry' }, d)).rejects.toThrow(
      new TurnInputError('やり直す返答はありません'),
    );
  });

  it('失敗の後に別の発言を送ると、失敗した発言にまとめて送る', async () => {
    const failed = project({
      history: [{ role: 'user', content: [{ type: 'text', text: START_MESSAGE }] }],
      needsRetry: true,
    });
    const { deps: d, calls } = deps([message([text('はい')])]);
    await runTurn(failed, { kind: 'text', text: '夜がいい' }, d);
    expect(calls[0]?.messages).toEqual([
      {
        role: 'user',
        content: [
          { type: 'text', text: START_MESSAGE },
          { type: 'text', text: '夜がいい' },
        ],
      },
    ]);
  });

  it('Claude を呼ぶたびに返答の使用量をプロジェクトの合計に足す', async () => {
    const { deps: d } = deps([
      message([tool('c1', 'set_ar_config', config)], 'tool_use', usageOf(100, 2000, 300, 50)),
      message([text('できました')], 'end_turn', {
        ...usageOf(7, 8, 9, 10),
        cache_creation: { ephemeral_5m_input_tokens: 4, ephemeral_1h_input_tokens: 5 },
      } as BetaMessage['usage']),
    ]);
    const before = project({
      usage: {
        inputTokens: 1,
        cacheReadTokens: 1,
        cacheWriteTokens: 1,
        cacheWrite1hTokens: 1,
        outputTokens: 1,
      },
    });
    const result = await runTurn(before, { kind: 'text', text: '作って' }, d);
    expect(result.usage).toEqual({
      inputTokens: 108,
      cacheReadTokens: 2009,
      cacheWriteTokens: 310,
      cacheWrite1hTokens: 6,
      outputTokens: 61,
    });
    expect(before.usage.inputTokens).toBe(1);
  });

  it('途中で切れた・断られた・検証エラーで打ち切った返答の使用量も足す。返答が無かった呼び出しは足さない', async () => {
    const cut = await runTurn(
      project(),
      { kind: 'start' },
      deps([message([text('途中')], 'max_tokens', usageOf(1, 2, 3, 4))]).deps,
    );
    expect(cut.usage).toEqual({
      ...EMPTY_USAGE,
      inputTokens: 1,
      cacheReadTokens: 2,
      cacheWriteTokens: 3,
      outputTokens: 4,
    });

    const refused = await runTurn(
      project(),
      { kind: 'start' },
      deps([message([], 'refusal', usageOf(5, 6, 7, 8))]).deps,
    );
    expect(refused.usage).toEqual({
      ...EMPTY_USAGE,
      inputTokens: 5,
      cacheReadTokens: 6,
      cacheWriteTokens: 7,
      outputTokens: 8,
    });

    const bad = { ...config, title: '' };
    const gaveUp = await runTurn(
      project(),
      { kind: 'start' },
      deps(
        Array.from({ length: 5 }, () =>
          message([tool('c', 'set_ar_config', bad)], 'tool_use', usageOf(1, 0, 0, 1)),
        ),
      ).deps,
    );
    expect(gaveUp.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.config });
    expect(gaveUp.usage).toEqual({ ...EMPTY_USAGE, inputTokens: 5, outputTokens: 5 });

    const failed = await runTurn(project(), { kind: 'start' }, deps([new Error('network')]).deps);
    expect(failed.usage).toEqual(EMPTY_USAGE);
  });

  it('途中で切れた返答は会話に入れず、再送を促す', async () => {
    const { deps: d } = deps([message([text('途中')], 'max_tokens')]);
    const result = await runTurn(project(), { kind: 'start' }, d);
    expect(result.history).toHaveLength(1);
    expect(result.timeline).toEqual([{ kind: 'error', text: MESSAGES.failed }]);
    expect(result.needsRetry).toBe(true);
  });

  it('断られたら理由を伝えて終える（再送は出さない）', async () => {
    const { deps: d } = deps([message([], 'refusal')]);
    const result = await runTurn(project(), { kind: 'start' }, d);
    expect(result.timeline).toEqual([{ kind: 'error', text: MESSAGES.refusal }]);
    expect(MESSAGES.refusal).toBe('この依頼には応えられませんでした。内容を変えて送ってください');
    expect(result.needsRetry).toBe(false);
    // 開始の依頼はこちらが作った文なので残す（会話は始まったものとして扱う）
    expect(result.history).toEqual([
      { role: 'user', content: [{ type: 'text', text: START_MESSAGE }] },
    ]);
    await expect(runTurn(result, { kind: 'start' }, d)).rejects.toThrow('会話はもう始まっています');
  });

  const greeted = () =>
    project({
      history: [
        { role: 'user', content: [{ type: 'text', text: START_MESSAGE }] },
        { role: 'assistant', content: [text('こんにちは') as never] },
      ],
    });

  it('断られた発言と返答は会話から外し、次の発言には含めない', async () => {
    const { deps: d, calls } = deps([
      message([text('できません')], 'refusal'),
      message([text('了解')]),
    ]);
    const refused = await runTurn(greeted(), { kind: 'text', text: 'だめな依頼' }, d);
    expect(refused.history).toEqual(greeted().history);
    const next = await runTurn(refused, { kind: 'text', text: '別の依頼' }, d);
    expect(calls[1]?.messages.at(-1)).toEqual({
      role: 'user',
      content: [{ type: 'text', text: '別の依頼' }],
    });
    expect(next.timeline.at(-1)).toEqual({ kind: 'assistant', text: '了解' });
  });

  it('同じ送信の中でツールを呼んだ後に断られても、断られた発言は取り消した印に置き換える', async () => {
    const { deps: d, calls } = deps([
      message([tool('toolu_c', 'set_ar_config', config)], 'tool_use'),
      message([], 'refusal'),
      message([text('了解')]),
    ]);
    const refused = await runTurn(greeted(), { kind: 'text', text: 'だめな依頼' }, d);
    expect(refused.publishedVersion).toBe(1);
    expect(refused.history.slice(2)).toEqual([
      { role: 'user', content: [{ type: 'text', text: WITHDRAWN }] },
      { role: 'assistant', content: [tool('toolu_c', 'set_ar_config', config)] },
      {
        role: 'user',
        content: [{ type: 'tool_result', tool_use_id: 'toolu_c', content: expect.any(String) }],
      },
    ]);
    await runTurn(refused, { kind: 'text', text: '別の依頼' }, d);
    const sent = JSON.stringify(calls[2]?.messages);
    expect(sent).not.toContain('だめな依頼');
    expect(sent).toContain('別の依頼');
    expect(WITHDRAWN).toBe('（ユーザーはこの発言を取り消しました）');
  });

  it('質問への答えが断られたら、答えを「答えなかった」に置き換える（ツールの結果の対は保つ）', async () => {
    const { deps: d } = deps([message([], 'refusal')]);
    const refused = await runTurn(questionedProject(), { kind: 'text', text: 'だめな答え' }, d);
    expect(refused.history.at(-1)).toEqual({
      role: 'user',
      content: [
        { type: 'tool_result', tool_use_id: 'toolu_other', content: 'ok' },
        { type: 'tool_result', tool_use_id: 'toolu_q', content: UNANSWERED },
      ],
    });
    expect(JSON.stringify(refused.history)).not.toContain('だめな答え');
  });

  it('手で編集した知らせを送る。質問が出ていれば答えずに次へ進んだことにする', async () => {
    const edited = { ...config, title: '星の森' };
    const { deps: d, calls } = deps([message([text('受け取りました')])]);
    const result = await runTurn(
      { ...questionedProject(), config, publishedVersion: 2 },
      { kind: 'edit', target: 'lp', before: config, config: edited, version: 2 },
      d,
    );
    expect(calls[0]?.messages.at(-1)?.content).toEqual([
      { type: 'tool_result', tool_use_id: 'toolu_other', content: 'ok' },
      { type: 'tool_result', tool_use_id: 'toolu_q', content: UNANSWERED },
      { type: 'text', text: editMessage('lp', config, edited, 2) },
    ]);
    expect(result.timeline[0]).toMatchObject({ kind: 'question', answer: null });
    expect(result.timeline.slice(1)).toEqual([
      { kind: 'user', text: 'LP を手で編集しました' },
      { kind: 'assistant', text: '受け取りました' },
    ]);
    expect(result.pendingQuestion).toBeNull();
    expect(result.needsRetry).toBe(false);
  });

  it('手で編集した知らせは、質問が無ければ文だけを送る', async () => {
    const { deps: d, calls } = deps([message([text('はい')])]);
    await runTurn(
      greeted(),
      { kind: 'edit', target: 'scene', before: null, config, version: 1 },
      d,
    );
    expect(calls[0]?.messages.at(-1)).toEqual({
      role: 'user',
      content: [{ type: 'text', text: editMessage('scene', null, config, 1) }],
    });
  });

  it('手で編集した知らせの後に断られても、知らせの文は残す（設定は書き出し済みの事実のため）', async () => {
    const { deps: d } = deps([message([], 'refusal')]);
    const refused = await runTurn(
      greeted(),
      { kind: 'edit', target: 'lp', before: null, config, version: 1 },
      d,
    );
    expect(refused.history.at(-1)).toEqual({
      role: 'user',
      content: [{ type: 'text', text: editMessage('lp', null, config, 1) }],
    });
    expect(refused.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.refusal });
  });

  it('前の内容に戻した知らせを送り、断られても知らせの文は残す。質問は答えずに次へ進んだことにする', async () => {
    const restore = {
      kind: 'restore',
      from: 1,
      before: { ...config, title: '星の森' },
      config,
      version: 3,
    } as const;
    const sent = { type: 'text', text: restoreMessage(1, restore.before, config, 3) };
    const { deps: d, calls } = deps([message([text('戻りました')])]);
    const result = await runTurn(
      { ...questionedProject(), config, publishedVersion: 3 },
      restore,
      d,
    );
    expect(calls[0]?.messages.at(-1)?.content).toEqual([
      { type: 'tool_result', tool_use_id: 'toolu_other', content: 'ok' },
      { type: 'tool_result', tool_use_id: 'toolu_q', content: UNANSWERED },
      sent,
    ]);
    expect(result.timeline.slice(1)).toEqual([
      { kind: 'user', text: 'バージョン 1 に戻しました' },
      { kind: 'assistant', text: '戻りました' },
    ]);
    expect(result.pendingQuestion).toBeNull();

    const refused = await runTurn(greeted(), restore, deps([message([], 'refusal')]).deps);
    expect(refused.history.at(-1)).toEqual({ role: 'user', content: [sent] });
  });

  it('アップロードを伝えた後に断られても、アップロードを伝える文は残す', async () => {
    const image = {
      file: 'image-1.png',
      width: 4096,
      height: 2048,
      bytes: 1_000_000,
      colors: { main: [{ color: '#D7263D', share: 100 }], edge: '#D7263D' },
    };
    const { deps: d } = deps([message([], 'refusal')]);
    const refused = await runTurn(
      { ...greeted(), uploads: [image] },
      { kind: 'upload', image, questionId: null },
      d,
    );
    expect(uploadMessage(image)).toContain('#D7263D');
    expect(refused.history.at(-1)).toEqual({
      role: 'user',
      content: [{ type: 'text', text: uploadMessage(image) }],
    });
  });

  it('画像のカードへのアップロードの後に断られても、アップロードした画像の回答は残す', async () => {
    const card: Question = {
      id: 'toolu_q',
      text: 'ロゴを選んでください',
      options: [{ label: '画像を使わない', value: 'skip' }],
      multiple: false,
      allowText: false,
      image: true,
    };
    const base = questionedProject();
    base.pendingQuestion = card;
    base.timeline = [{ kind: 'question', question: card, answer: null }];
    const image = {
      file: 'image-1.png',
      width: 512,
      height: 512,
      bytes: 40_000,
      colors: { main: [{ color: '#D7263D', share: 100 }], edge: '#D7263D' },
    };
    base.uploads = [image];
    const { deps: d } = deps([message([], 'refusal')]);
    const refused = await runTurn(base, { kind: 'upload', image, questionId: 'toolu_q' }, d);
    expect(refused.history.at(-1)).toEqual({
      role: 'user',
      content: [
        { type: 'tool_result', tool_use_id: 'toolu_other', content: 'ok' },
        { type: 'tool_result', tool_use_id: 'toolu_q', content: uploadAnswer(image, 'lp') },
      ],
    });
    expect(refused.timeline[0]).toEqual({
      kind: 'question',
      question: card,
      answer: '画像をアップロードしました（512×512）',
    });
  });

  it('360 度背景のカードへのアップロードの後に断られても、回答は残す', async () => {
    const card: Question = {
      id: 'toolu_q',
      text: '360 度カメラで撮った写真を選んでください',
      options: [{ label: '画像を使わない', value: 'skip' }],
      multiple: false,
      allowText: false,
      image: true,
      purpose: 'background',
    };
    const base = questionedProject();
    base.pendingQuestion = card;
    base.timeline = [{ kind: 'question', question: card, answer: null }];
    const image = { file: 'image-1.jpg', width: 5376, height: 2688, bytes: 6 * 1024 * 1024 };
    base.uploads = [image];
    const { deps: d } = deps([message([], 'refusal')]);
    const refused = await runTurn(base, { kind: 'upload', image, questionId: 'toolu_q' }, d);
    expect(refused.history.at(-1)?.content).toContainEqual({
      type: 'tool_result',
      tool_use_id: 'toolu_q',
      content: uploadAnswer(image, 'background'),
    });
  });

  it('かざす画像・動画のカードへのアップロードの後に断られても、回答は残す', async () => {
    const card: Question = {
      id: 'toolu_q',
      text: 'かざす画像を選んでください',
      options: [{ label: '画像を使わない', value: 'skip' }],
      multiple: false,
      allowText: false,
      image: true,
      purpose: 'target',
    };
    const base = questionedProject();
    base.pendingQuestion = card;
    base.timeline = [{ kind: 'question', question: card, answer: null }];
    const image = {
      file: 'image-1.jpg',
      width: 1200,
      height: 1600,
      bytes: 1,
      target: { features: 9 },
    };
    base.uploads = [image];
    const { deps: d } = deps([message([], 'refusal')]);
    const refused = await runTurn(base, { kind: 'upload', image, questionId: 'toolu_q' }, d);
    expect(refused.history.at(-1)?.content).toContainEqual({
      type: 'tool_result',
      tool_use_id: 'toolu_q',
      content: uploadAnswer(image, 'target'),
    });

    const videoCard: Question = { ...card, purpose: 'video' };
    const withVideo = questionedProject();
    withVideo.pendingQuestion = videoCard;
    withVideo.timeline = [{ kind: 'question', question: videoCard, answer: null }];
    const media = { file: 'video-1.mp4', kind: 'video', bytes: 1, seconds: 3 } as const;
    withVideo.media = [media];
    const again = deps([message([], 'refusal')]);
    const refusedVideo = await runTurn(
      withVideo,
      { kind: 'media', media, questionId: 'toolu_q' },
      again.deps,
    );
    expect(refusedVideo.history.at(-1)?.content).toContainEqual({
      type: 'tool_result',
      tool_use_id: 'toolu_q',
      content: mediaAnswer(media),
    });
  });

  it('前の版の開始の文の後に断られても、開始の文は残す', async () => {
    const legacy = '360 度 AR のページを作りたいです。ヒアリングを始めてください。';
    expect(LEGACY_START_MESSAGES).toEqual([legacy]);
    const base = project({
      history: [{ role: 'user', content: [{ type: 'text', text: legacy }] }],
    });
    base.needsRetry = true;
    base.sendStart = { from: 0, answerId: null };
    const { deps: d } = deps([message([], 'refusal')]);
    const refused = await runTurn(base, { kind: 'retry' }, d);
    expect(refused.history).toEqual([{ role: 'user', content: [{ type: 'text', text: legacy }] }]);
  });

  it('前に失敗した送信の発言も、断られたら一緒に外す', async () => {
    const failed = project({
      ...greeted(),
      history: [
        ...greeted().history,
        { role: 'user', content: [{ type: 'text', text: '前のだめな依頼' }] },
      ],
      needsRetry: true,
    });
    const { deps: d } = deps([message([], 'refusal')]);
    const refused = await runTurn(failed, { kind: 'retry' }, d);
    expect(refused.history).toEqual(greeted().history);
  });

  it('ツールを呼んだ後に失敗した送信を再送して断られても、最初の発言まで外す', async () => {
    const { deps: d } = deps([
      message([text('設定します'), tool('toolu_c', 'set_ar_config', config)], 'tool_use'),
      new Error('timeout'),
      message([], 'refusal'),
    ]);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const failed = await runTurn(greeted(), { kind: 'text', text: 'だめな依頼' }, d);
    expect(failed.needsRetry).toBe(true);
    const refused = await runTurn(failed, { kind: 'retry' }, d);
    expect(JSON.stringify(refused.history)).not.toContain('だめな依頼');
    // Claude がこの送信の中で書いた文は残す
    expect(refused.history[3]).toEqual({
      role: 'assistant',
      content: [text('設定します'), tool('toolu_c', 'set_ar_config', config)],
    });
    expect(refused.history[2]).toEqual({
      role: 'user',
      content: [{ type: 'text', text: WITHDRAWN }],
    });
  });

  it('質問への答えの送信が失敗し、再送して断られても、答えを「答えなかった」に置き換える', async () => {
    const { deps: d } = deps([
      message([tool('toolu_c', 'set_ar_config', config)], 'tool_use'),
      new Error('timeout'),
      message([], 'refusal'),
    ]);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const failed = await runTurn(questionedProject(), { kind: 'text', text: 'だめな答え' }, d);
    const refused = await runTurn(failed, { kind: 'retry' }, d);
    expect(JSON.stringify(refused.history)).not.toContain('だめな答え');
    expect(refused.history[2]).toEqual({
      role: 'user',
      content: [
        { type: 'tool_result', tool_use_id: 'toolu_other', content: 'ok' },
        { type: 'tool_result', tool_use_id: 'toolu_q', content: UNANSWERED },
      ],
    });
    // 画面の質問も「答えずに先へ進んだ」に戻す
    expect(refused.timeline.find((t) => t.kind === 'question')).toMatchObject({ answer: null });
  });

  it('質問に答えていない発言が断られても、前に答えた質問の答えは消さない', async () => {
    const answered = project({
      ...greeted(),
      timeline: [
        {
          kind: 'question',
          question: {
            id: 'toolu_old',
            text: '時間帯は？',
            options: [],
            multiple: false,
            allowText: true,
            image: false,
          },
          answer: '夜',
        },
      ],
    });
    const { deps: d } = deps([message([], 'refusal')]);
    const refused = await runTurn(answered, { kind: 'text', text: 'だめな依頼' }, d);
    expect(refused.timeline[0]).toMatchObject({ kind: 'question', answer: '夜' });
  });

  it('前の送信が書き出しで終わっていても、断られたときにその送信の発言は外さない', async () => {
    const { deps: d } = deps([
      message([text('設定します'), tool('toolu_c', 'set_ar_config', config)], 'tool_use'),
      message([]),
      message([], 'refusal'),
    ]);
    const done = await runTurn(greeted(), { kind: 'text', text: '夜にして' }, d);
    expect(done.needsRetry).toBe(false);
    const refused = await runTurn(done, { kind: 'text', text: 'だめな依頼' }, d);
    const sent = JSON.stringify(refused.history);
    expect(sent).toContain('夜にして');
    expect(sent).not.toContain('だめな依頼');
    expect(refused.history.at(-1)).toEqual({
      role: 'user',
      content: [{ type: 'tool_result', tool_use_id: 'toolu_c', content: expect.any(String) }],
    });
  });

  it('同じ送信の中で形の誤った質問を出した後に断られても、発言を外し、誤りの結果は変えない', async () => {
    const { deps: d } = deps([
      message([tool('toolu_bad', 'ask_user', { text: '' })], 'tool_use'),
      message([], 'refusal'),
    ]);
    const refused = await runTurn(greeted(), { kind: 'text', text: 'だめな依頼' }, d);
    expect(JSON.stringify(refused.history)).not.toContain('だめな依頼');
    expect(refused.history.at(-1)).toEqual({
      role: 'user',
      content: [
        expect.objectContaining({ type: 'tool_result', tool_use_id: 'toolu_bad', is_error: true }),
      ],
    });
  });

  it('送信の始まりは project に保存し、再送でもその位置から外す', async () => {
    const { deps: d } = deps([new Error('timeout')]);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const failed = await runTurn(questionedProject(), { kind: 'text', text: 'だめな答え' }, d);
    expect(failed.sendStart).toEqual({ from: 2, answerId: 'toolu_q' });
    // 失敗の後に続けて送った発言も同じ送信として、最初の位置を使い続ける
    const { deps: more } = deps([new Error('timeout'), message([], 'refusal')]);
    const again = await runTurn(failed, { kind: 'text', text: '続きのだめな依頼' }, more);
    expect(again.sendStart).toEqual({ from: 2, answerId: 'toolu_q' });
    const refused = await runTurn(again, { kind: 'retry' }, more);
    const sent = JSON.stringify(refused.history);
    expect(sent).not.toContain('だめな答え');
    expect(sent).not.toContain('続きのだめな依頼');
    expect(refused.history.at(-1)).toEqual({
      role: 'user',
      content: [
        { type: 'tool_result', tool_use_id: 'toolu_other', content: 'ok' },
        { type: 'tool_result', tool_use_id: 'toolu_q', content: UNANSWERED },
      ],
    });
  });

  it('再送を待っている会話が Claude の返答で終わっていても、中身の無い発言は足さない', async () => {
    const { deps: d, calls } = deps([message([text('了解')])]);
    await runTurn(project({ ...greeted(), needsRetry: true }), { kind: 'retry' }, d);
    expect(calls[0]?.messages).toEqual(greeted().history);
  });

  it('書き出しの後に中身の無い返答が来ても、空の返答は会話に残さない', async () => {
    const { deps: d, calls } = deps([
      message([tool('toolu_c', 'set_ar_config', config)], 'tool_use'),
      message([]),
      message([text('了解')]),
    ]);
    const first = await runTurn(project(), { kind: 'start' }, d);
    expect(first.publishedVersion).toBe(1);
    expect(first.needsRetry).toBe(false);
    expect(first.history.some((m) => Array.isArray(m.content) && m.content.length === 0)).toBe(
      false,
    );
    await runTurn(first, { kind: 'text', text: '次へ' }, d);
    expect(calls[2]?.messages.some((m) => Array.isArray(m.content) && m.content.length === 0)).toBe(
      false,
    );
  });

  it('複数の文は改行でつないで 1 つの吹き出しにする', async () => {
    const { deps: d } = deps([message([text('一つ目'), thinking, text('二つ目')])]);
    const result = await runTurn(project(), { kind: 'start' }, d);
    expect(result.timeline).toEqual([{ kind: 'assistant', text: '一つ目\n二つ目' }]);
  });

  it('検証エラーが複数あれば 1 行ずつ返す', async () => {
    const { deps: d, calls } = deps([
      message(
        [
          tool('c', 'set_ar_config', {
            ...config,
            layout: { type: 'ring', distance: 25 },
            title: '',
          }),
        ],
        'tool_use',
      ),
      message([text('直します')]),
    ]);
    await runTurn(project(), { kind: 'start' }, d);
    expect(calls[1]?.messages[2]?.content).toEqual([
      {
        type: 'tool_result',
        tool_use_id: 'c',
        content:
          '設定に誤りがあります:\ntitle: 1 文字以上にしてください\nlayout.distance: 20 以下にしてください',
        is_error: true,
      },
    ]);
  });

  it('空白だけの文は吹き出しにしない', async () => {
    const { deps: d } = deps([message([text('  '), text('はい')])]);
    const result = await runTurn(project(), { kind: 'start' }, d);
    expect(result.timeline).toEqual([{ kind: 'assistant', text: 'はい' }]);
  });

  it('1 回の送信の処理全体を時間で打ち切り、再送できるようにする', async () => {
    const signals: AbortSignal[] = [];
    const createMessage = vi.fn(
      (_params: unknown, signal: AbortSignal) =>
        new Promise<BetaMessage>((_resolve, reject) => {
          signals.push(signal);
          signal.addEventListener('abort', () => reject(signal.reason));
        }),
    );
    const result = await runTurn(
      project(),
      { kind: 'start' },
      { createMessage, publish: vi.fn(), turnTimeoutMs: 30 },
    );
    expect(signals[0]?.aborted).toBe(true);
    expect(result.timeline).toEqual([{ kind: 'error', text: MESSAGES.failed }]);
    expect(result.needsRetry).toBe(true);
  });

  it('時間を過ぎていたら次の依頼を送らない', async () => {
    const publish = vi.fn(() => new Promise<void>((resolve) => setTimeout(resolve, 60)));
    const { deps: d, calls } = deps(
      [message([tool('c', 'set_ar_config', config)], 'tool_use'), message([text('はい')])],
      publish,
    );
    const result = await runTurn(project(), { kind: 'start' }, { ...d, turnTimeoutMs: 30 });
    expect(calls).toHaveLength(1);
    expect(result.publishedVersion).toBe(1);
    expect(result.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.failed });
    expect(result.needsRetry).toBe(true);
  });

  it('既定では 120 秒で打ち切る signal を渡す', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const {
      deps: d,
      deps: { createMessage },
    } = deps([message([text('はい')])]);
    await runTurn(project(), { kind: 'start' }, d);
    expect(timeout).toHaveBeenCalledWith(120_000);
    expect(TURN_TIMEOUT_MS).toBe(120_000);
    expect(createMessage.mock.calls[0]?.[1]).toBe(timeout.mock.results[0]?.value);
  });

  it('文も質問も書き出しも無いまま終わったら、空の返答を会話から外して再送を促す', async () => {
    const { deps: d, calls } = deps([message([]), message([text('こんにちは')])]);
    const failed = await runTurn(project(), { kind: 'start' }, d);
    expect(failed.timeline).toEqual([{ kind: 'error', text: MESSAGES.failed }]);
    expect(failed.needsRetry).toBe(true);
    expect(failed.history).toEqual([
      { role: 'user', content: [{ type: 'text', text: START_MESSAGE }] },
    ]);
    const retried = await runTurn(failed, { kind: 'retry' }, d);
    expect(calls[1]?.messages).toEqual([
      { role: 'user', content: [{ type: 'text', text: START_MESSAGE }] },
    ]);
    expect(retried.timeline.at(-1)).toEqual({ kind: 'assistant', text: 'こんにちは' });
    expect(retried.needsRetry).toBe(false);
  });

  it('思考だけの返答で終わったときも、その返答を会話から外して再送を促す', async () => {
    const { deps: d } = deps([message([thinking])]);
    const failed = await runTurn(project(), { kind: 'start' }, d);
    expect(failed.needsRetry).toBe(true);
    expect(failed.history).toEqual([
      { role: 'user', content: [{ type: 'text', text: START_MESSAGE }] },
    ]);
  });

  it('途中で止まった回の再送が、書き出しだけで終わっても、書き出したことを会話に残す', async () => {
    const { deps: d } = deps([
      message([tool('c', 'set_ar_config', { ...config, title: '別' })], 'tool_use'),
      message([]),
    ]);
    const stopped = project({
      config,
      publishedVersion: 1,
      needsRetry: true,
      history: [{ role: 'user', content: [{ type: 'text', text: '変えて' }] }],
      timeline: [{ kind: 'user', text: '変えて' }],
    });
    const result = await runTurn(stopped, { kind: 'retry' }, d);
    expect(result.timeline).toStrictEqual([
      { kind: 'user', text: '変えて' },
      { kind: 'assistant', text: 'プレビューを更新しました', published: true },
    ]);
  });

  it('書き出しだけで終わった返答は成功として扱う', async () => {
    const { deps: d } = deps([
      message([tool('c', 'set_ar_config', config)], 'tool_use'),
      message([]),
    ]);
    const result = await runTurn(project(), { kind: 'start' }, d);
    expect(result.publishedVersion).toBe(1);
    expect(result.needsRetry).toBe(false);
  });

  it('Claude に送る前に、発言を入れて再送できる状態で保存する', async () => {
    const saved: ProjectRecord[] = [];
    const { deps: d } = deps([message([text('はい')])]);
    const checkpoint = async (r: ProjectRecord) => {
      saved.push(structuredClone(r));
    };
    const result = await runTurn(project(), { kind: 'text', text: '森' }, { ...d, checkpoint });
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      needsRetry: true,
      timeline: [{ kind: 'user', text: '森' }],
      history: [{ role: 'user', content: [{ type: 'text', text: '森' }] }],
    });
    expect(result.needsRetry).toBe(false);
  });

  it('ツールを呼び続けるときは 10 回で打ち切る', async () => {
    const loop = Array.from({ length: 10 }, (_, i) =>
      message([tool(`c${i}`, 'set_ar_config', config)], 'tool_use'),
    );
    const { deps: d, calls } = deps(loop);
    const result = await runTurn(project(), { kind: 'start' }, d);
    expect(calls).toHaveLength(10);
    expect(result.publishedVersion).toBe(10);
    expect(result.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.failed });
    expect(result.needsRetry).toBe(true);
  });
});
