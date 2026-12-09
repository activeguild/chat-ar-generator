import { AuthenticationError, CredentialsError, InternalServerError } from '@anthropic-ai/sdk';
import type {
  BetaContentBlock,
  BetaMessage,
  MessageCreateParamsNonStreaming as BetaMessageCreateParamsNonStreaming,
} from '@anthropic-ai/sdk/resources/beta';
import { describe, expect, it, vi } from 'vitest';
import type { Ar360Config } from '../ar360/config';
import type { ProjectRecord } from '../projects/store';
import type { Question } from '../projects/types';
import { EMPTY_USAGE } from '../projects/usage';
import {
  type AgentDeps,
  MESSAGES,
  MODEL,
  runTurn,
  TOOL_SKIPPED,
  TURN_TIMEOUT_MS,
  TurnInputError,
  UNANSWERED,
  uploadAnswer,
  uploadMessage,
  WITHDRAWN,
} from './agent';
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
    backend: 'api',
    usage: EMPTY_USAGE,
    sessionId: null,
    retryPrompt: null,
    sendStart: null,
    withdrawnQuestion: null,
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

/** UTF-8 のバイト列を Windows-1252 として読んだ形（仕様 R23 の文字化け）を作る */
const garble = (t: string) => new TextDecoder('windows-1252').decode(new TextEncoder().encode(t));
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
        text: 'ユーザーがチャット欄から画像をアップロードしました（ファイル名 image-2.png、4096×2048、3.0 MB）。横:縦が 2:1 なので 360 度背景に使えます。用途（360 度背景にするか・LP に使うか・使わないか）を ask_user で確認してから使ってください。360 度背景なら background を { "type": "image", "file": "image-2.png" }、LP なら lp の image・logo の部品や背景の file に "image-2.png" を指定します。',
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
      'ユーザーがチャット欄から画像をアップロードしました（ファイル名 image-3.jpg、1200×800、200 KB）。横:縦が 2:1 ではないので、360 度背景にするとゆがみます。用途（360 度背景にするか・LP に使うか・使わないか）を ask_user で確認してから使ってください。360 度背景なら background を { "type": "image", "file": "image-3.jpg" }、LP なら lp の image・logo の部品や背景の file に "image-3.jpg" を指定します。',
    );
    expect(
      uploadMessage({ file: 'image-4.jpg', width: 8192, height: 4096, bytes: 6 * 1024 * 1024 }),
    ).toContain(
      '"image-4.jpg" を指定します。この画像は LP の上限（5 MB 以下・4096×4096 画素以下）を超えるので、LP には使えません。',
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
          '画像がアップロードされました（ファイル名 image-2.png、512×512）。この質問の用途に、file に "image-2.png" を指定して使ってください。',
      },
    ]);
    expect(result.timeline).toEqual([
      { kind: 'question', question: card, answer: '画像をアップロードしました（512×512）' },
      { kind: 'user', text: '画像をアップロードしました（512×512）' },
      { kind: 'assistant', text: 'ロゴにしました' },
    ]);
    expect(result.pendingQuestion).toBeNull();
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
    expect(result.timeline).toEqual([{ kind: 'assistant', text: 'できました' }]);
    expect(result.history).toHaveLength(4);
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

  it('enum の誤り・中と最上位の未知の項目も日本語の文で返す（Claude Code の経路と同じ文）', async () => {
    const { deps: d, calls } = deps([
      message(
        [
          tool('toolu_c', 'set_ar_config', {
            ...config,
            objects: [{ shape: 'pyramid', color: '#FFFFFF', label: '' }],
            layout: { type: 'ring', distance: 5, foo: 1 },
            topExtra: 1,
          }),
        ],
        'tool_use',
      ),
      message([text('直しました')]),
    ]);
    await runTurn(project(), { kind: 'start' }, d);
    expect(calls[1]?.messages.at(-1)?.content).toEqual([
      {
        type: 'tool_result',
        tool_use_id: 'toolu_c',
        content:
          '設定に誤りがあります:\nobjects.0.shape: torusKnot / icosahedron / octahedron / torus / dodecahedron / cone / box / sphere / tetrahedron のどれかにしてください\n' +
          'layout: 使えない項目があります: foo\n' +
          '(全体): 使えない項目があります: topExtra',
        is_error: true,
      },
    ]);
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

  it('自動生成の背景はアップロードがあってもそのまま書き出す', async () => {
    const publish = vi.fn(async () => {});
    const procedural = {
      ...config,
      background: {
        type: 'procedural',
        sky: { top: '#000000', middle: '#111111', horizon: '#222222' },
        stars: 0,
        celestial: 'none',
        celestialAzimuth: 0,
        mountains: { far: '#333333', near: '#444444' },
        ground: '#555555',
        gridLine: '#666666',
      },
    };
    const { deps: d } = deps(
      [message([tool('c', 'set_ar_config', procedural)], 'tool_use'), message([text('はい')])],
      publish,
    );
    const base = project({
      uploads: [{ file: 'image-1.png', width: 2, height: 1, bytes: 1_000_000 }],
    });
    await runTurn(base, { kind: 'start' }, d);
    expect(publish).toHaveBeenCalledWith(procedural);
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

  it('5 回目の誤りで返答の途中で打ち切り、同じ返答の残りのツールは実行しない', async () => {
    const wrong = (id: string) =>
      tool(id, 'set_ar_config', { layout: { type: 'ring', distance: 0 } });
    const {
      deps: d,
      calls,
      publish,
    } = deps([
      message(
        [
          wrong('1'),
          wrong('2'),
          wrong('3'),
          wrong('4'),
          wrong('5'),
          tool('6', 'set_ar_config', config),
          ask('7'),
        ],
        'tool_use',
      ),
    ]);
    const result = await runTurn(project(), { kind: 'start' }, d);
    expect(calls).toHaveLength(1);
    expect(publish).not.toHaveBeenCalled();
    expect(result.publishedVersion).toBe(0);
    expect(result.config).toBeNull();
    expect(result.pendingQuestion).toBeNull();
    expect(result.needsRetry).toBe(true);
    expect(result.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.config });
    // 実行しなかった呼び出しにも結果を返したことにして、次に送る会話を壊さない
    const results = result.history.at(-1)?.content as { tool_use_id: string; content: string }[];
    expect(results.map((r) => r.tool_use_id)).toEqual(['1', '2', '3', '4', '5', '6', '7']);
    expect(results.slice(5)).toEqual([
      { type: 'tool_result', tool_use_id: '6', is_error: true, content: TOOL_SKIPPED },
      { type: 'tool_result', tool_use_id: '7', is_error: true, content: TOOL_SKIPPED },
    ]);
    expect(TOOL_SKIPPED).toBe('誤りが上限に達したため実行しませんでした');
  });

  it('ask_user の形の誤りも設定の誤りと合わせて数え、5 回目が質問なら質問の文言で打ち切る', async () => {
    const badAsk = (id: string) => tool(id, 'ask_user', { text: 'あ'.repeat(201) });
    const wrong = (id: string) =>
      tool(id, 'set_ar_config', { layout: { type: 'ring', distance: 0 } });
    const turn = (blocks: BetaContentBlock[]) => message(blocks, 'tool_use');

    const questions = deps([1, 2, 3, 4, 5].map((i) => turn([badAsk(`${i}`)])));
    const q = await runTurn(project(), { kind: 'start' }, questions.deps);
    expect(questions.calls).toHaveLength(5);
    expect(q.needsRetry).toBe(true);
    expect(q.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.question });
    expect(MESSAGES.question).toBe('質問を作れませんでした。もう一度送ってください');

    const lastQuestion = deps([
      turn([wrong('1'), wrong('2'), wrong('3'), wrong('4'), badAsk('5'), wrong('6')]),
    ]);
    const lq = await runTurn(project(), { kind: 'start' }, lastQuestion.deps);
    expect(lq.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.question });

    const lastConfig = deps([
      turn([badAsk('1'), badAsk('2')]),
      turn([badAsk('3'), badAsk('4'), wrong('5'), badAsk('6')]),
    ]);
    const lc = await runTurn(project(), { kind: 'start' }, lastConfig.deps);
    expect(lastConfig.calls).toHaveLength(2);
    expect(lc.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.config });
  });

  it('誤りが 4 回までなら、続く正しい質問・設定は打ち切らずに受け付ける', async () => {
    const badAsk = (id: string) => tool(id, 'ask_user', { text: 'あ'.repeat(201) });
    const wrong = (id: string) =>
      tool(id, 'set_ar_config', { layout: { type: 'ring', distance: 0 } });
    const asking = deps([
      message([wrong('1'), badAsk('2'), wrong('3'), badAsk('4'), ask('5')], 'tool_use'),
    ]);
    const asked = await runTurn(project(), { kind: 'start' }, asking.deps);
    expect(asked.needsRetry).toBe(false);
    expect(asked.pendingQuestion?.id).toBe('5');

    const writing = deps([
      message([badAsk('1'), badAsk('2'), badAsk('3'), badAsk('4')], 'tool_use'),
      message([tool('5', 'set_ar_config', config)], 'tool_use'),
      message([text('書き出しました')]),
    ]);
    const wrote = await runTurn(project(), { kind: 'start' }, writing.deps);
    expect(wrote.needsRetry).toBe(false);
    expect(wrote.publishedVersion).toBe(1);
  });

  it('正しい質問の後に 5 回目の誤りが来たら、質問を取り下げて打ち切り、会話を壊さない', async () => {
    const wrong = (id: string) =>
      tool(id, 'set_ar_config', { layout: { type: 'ring', distance: 0 } });
    const before = project({ timeline: [{ kind: 'assistant', text: '前の発言' }] });
    const { deps: d } = deps([
      message([wrong('1'), wrong('2'), wrong('3'), wrong('4'), ask('q'), wrong('5')], 'tool_use'),
    ]);
    const result = await runTurn(before, { kind: 'start' }, d);
    expect(result.pendingQuestion).toBeNull();
    expect(result.pendingToolUseId).toBeNull();
    expect(result.pendingToolResults).toEqual([]);
    expect(result.timeline.some((t) => t.kind === 'question')).toBe(false);
    expect(result.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.config });
    expect(result.timeline.at(0)).toEqual({ kind: 'assistant', text: '前の発言' });
    expect(result.needsRetry).toBe(true);
    // 会話の中のすべての tool_use に、呼び出しの順で結果がある
    const results = result.history.at(-1)?.content as { tool_use_id: string }[];
    expect(results.map((r) => r.tool_use_id)).toEqual(['1', '2', '3', '4', 'q', '5']);
    expect(results[4]).toEqual({
      type: 'tool_result',
      tool_use_id: 'q',
      is_error: true,
      content: TOOL_SKIPPED,
    });
  });

  it('打ち切った後の再送では、誤りを 0 から数え直す', async () => {
    const bad = (id: string) =>
      message([tool(id, 'set_ar_config', { layout: { type: 'ring', distance: 0 } })], 'tool_use');
    const first = deps([bad('1'), bad('2'), bad('3'), bad('4'), bad('5')]);
    const failed = await runTurn(project(), { kind: 'start' }, first.deps);
    expect(failed.needsRetry).toBe(true);

    const again = deps([
      bad('6'),
      bad('7'),
      bad('8'),
      bad('9'),
      message([tool('10', 'set_ar_config', config)], 'tool_use'),
      message([text('書き出しました')]),
    ]);
    const retried = await runTurn(failed, { kind: 'retry' }, again.deps);
    expect(retried.needsRetry).toBe(false);
    expect(retried.publishedVersion).toBe(1);
  });

  it('正しい書き出しの後に 5 回目の誤りが来たら、書き出しは残して打ち切る', async () => {
    const wrong = (id: string) =>
      tool(id, 'set_ar_config', { layout: { type: 'ring', distance: 0 } });
    const { deps: d, publish } = deps([
      message([wrong('1'), wrong('2'), wrong('3'), wrong('4')], 'tool_use'),
      message([tool('5', 'set_ar_config', config), wrong('6')], 'tool_use'),
    ]);
    const result = await runTurn(project(), { kind: 'start' }, d);
    expect(publish).toHaveBeenCalledTimes(1);
    expect(result.publishedVersion).toBe(1);
    expect(result.config).toEqual(config);
    expect(result.needsRetry).toBe(true);
    expect(result.timeline.at(-1)).toEqual({ kind: 'error', text: MESSAGES.config });
  });

  it('1 回の返答で 2 つ目の質問を出した誤りは数えない', async () => {
    const wrong = (id: string) =>
      tool(id, 'set_ar_config', { layout: { type: 'ring', distance: 0 } });
    const { deps: d } = deps([
      message([wrong('1'), wrong('2'), wrong('3'), wrong('4'), ask('5'), ask('6')], 'tool_use'),
    ]);
    const result = await runTurn(project(), { kind: 'start' }, d);
    expect(result.needsRetry).toBe(false);
    expect(result.pendingQuestion?.id).toBe('5');
    expect(result.pendingToolResults.at(-1)).toEqual({
      type: 'tool_result',
      tool_use_id: '6',
      is_error: true,
      content: '1 回の返答で出せる質問は 1 つだけです。',
    });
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
          '質問の形が正しくありません。text（1〜200 文字）・options（選択肢の配列。8 個まで、自由記述だけなら []。label と value はそれぞれ 1〜40 文字）・multiple と allowText（true か false）は必須で、image は省略するか true か false にします。image が true でなければ、選択肢か自由記述のどちらかが必要です。',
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

  it('Claude から届いた質問・設定・発言の文字化けは、元の文字に戻してから検証する（会話の記録は届いたまま）', async () => {
    const publish = vi.fn(async () => {});
    // どれも化けたままなら上限（タイトル 40・選択肢 40・質問 200 文字）を超え、戻せば収まる長さ
    const title = 'プラネタリウム展示ツアー体験会へようこそ';
    const label = 'プラネタリウム展示ツアー体験会';
    const question = 'どれにしますか'.repeat(10);
    const garbledAsk = tool('t1', 'ask_user', {
      text: garble(question),
      options: [{ label: garble(label), value: 'a' }],
      multiple: false,
      allowText: true,
    });
    const { deps: d } = deps(
      [
        message([tool('c', 'set_ar_config', { ...config, title: garble(title) })], 'tool_use'),
        message([text(garble('できました')), garbledAsk], 'tool_use'),
      ],
      publish,
    );
    const result = await runTurn(project(), { kind: 'start' }, d);
    expect(publish).toHaveBeenCalledWith({ ...config, title });
    expect(result.title).toBe(title);
    expect(result.pendingQuestion).toEqual({
      id: 't1',
      text: question,
      options: [{ label, value: 'a' }],
      multiple: false,
      allowText: true,
      image: false,
    });
    expect(result.timeline[0]).toEqual({ kind: 'assistant', text: 'できました' });
    expect(result.history.at(-1)).toEqual({
      role: 'assistant',
      content: [text(garble('できました')), garbledAsk],
    });
  });

  it('文字数の上限は戻した後の長さで見る（タイトル 40 文字は通り、41 文字は誤りとして返す）', async () => {
    const publish = vi.fn(async () => {});
    const title40 = 'ツ'.repeat(40);
    const { deps: d, calls } = deps(
      [
        message(
          [tool('c', 'set_ar_config', { ...config, title: garble(`${title40}ツ`) })],
          'tool_use',
        ),
        message([tool('c', 'set_ar_config', { ...config, title: garble(title40) })], 'tool_use'),
        message([text('できました')]),
      ],
      publish,
    );
    const result = await runTurn(project(), { kind: 'start' }, d);
    expect(calls[1]?.messages.at(-1)?.content).toEqual([
      {
        type: 'tool_result',
        tool_use_id: 'c',
        is_error: true,
        content: '設定に誤りがあります:\ntitle: 40 文字以下にしてください',
      },
    ]);
    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledWith({ ...config, title: title40 });
    expect(result.title).toBe(title40);
  });

  it('戻せない並び（途中が欠けた化け・ラテン文字の文）はエラーにせず、そのまま受け付ける', async () => {
    const publish = vi.fn(async () => {});
    const { deps: d } = deps(
      [
        message(
          [
            text('できましたãƒ'),
            tool('c', 'set_ar_config', { ...config, title: 'voilà—' }),
            tool('t1', 'ask_user', {
              text: 'Café… にしますか？',
              options: [{ label: 'ツアãƒ', value: 'a' }],
              multiple: false,
              allowText: false,
            }),
          ],
          'tool_use',
        ),
      ],
      publish,
    );
    const result = await runTurn(project(), { kind: 'start' }, d);
    expect(publish).toHaveBeenCalledWith({ ...config, title: 'voilà—' });
    expect(result.pendingQuestion?.text).toBe('Café… にしますか？');
    expect(result.pendingQuestion?.options).toEqual([{ label: 'ツアãƒ', value: 'a' }]);
    expect(result.timeline[0]).toEqual({ kind: 'assistant', text: 'できましたãƒ' });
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
    expect(MESSAGES.failed).toBe('返答を受け取れませんでした。もう一度送ってください');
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

  it('アップロードを伝えた後に断られても、アップロードを伝える文は残す', async () => {
    const image = { file: 'image-1.png', width: 4096, height: 2048, bytes: 1_000_000 };
    const { deps: d } = deps([message([], 'refusal')]);
    const refused = await runTurn(
      { ...greeted(), uploads: [image] },
      { kind: 'upload', image, questionId: null },
      d,
    );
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
    const image = { file: 'image-1.png', width: 512, height: 512, bytes: 40_000 };
    base.uploads = [image];
    const { deps: d } = deps([message([], 'refusal')]);
    const refused = await runTurn(base, { kind: 'upload', image, questionId: 'toolu_q' }, d);
    expect(refused.history.at(-1)).toEqual({
      role: 'user',
      content: [
        { type: 'tool_result', tool_use_id: 'toolu_other', content: 'ok' },
        { type: 'tool_result', tool_use_id: 'toolu_q', content: uploadAnswer(image) },
      ],
    });
    expect(refused.timeline[0]).toEqual({
      kind: 'question',
      question: card,
      answer: '画像をアップロードしました（512×512）',
    });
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
