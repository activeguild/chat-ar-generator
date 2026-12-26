import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { editConfig, editUploads } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import { stubMatchMedia } from '../../../test/matchMedia';
import { stubItemRects, stubScrollBox } from '../../../test/scrollBox';
import {
  addImage,
  addMedia,
  confirmEdit,
  fetchProject,
  fetchShare,
  restoreVersion,
  sendMessage,
  uploadImage,
} from '../../lib/api/projects';
import { STALE_OBJECT } from '../../lib/chat/objectRequests';
import type { ProjectView, Question } from '../../lib/projects/types';
import { EMPTY_USAGE } from '../../lib/projects/usage';
import {
  ChatScreen,
  MAX_TEXT_LENGTH,
  POLL_INTERVAL_MS,
  RESTORE_FAILED,
  RESTORE_REFUSED,
  TEXT_TOO_LONG,
} from './ChatScreen';

vi.mock('../../lib/api/projects', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  fetchDateMarks: vi.fn(async () => ({ version: 0, marks: [] })),
  fetchProject: vi.fn(),
  fetchShare: vi.fn(),
  sendMessage: vi.fn(),
  uploadImage: vi.fn(),
  confirmEdit: vi.fn(),
  restoreVersion: vi.fn(),
  addImage: vi.fn(),
  addMedia: vi.fn(),
}));

const NOT_IMAGE = 'JPEG・PNG・WebP・AVIF の画像を選んでください';
const MAX_IMAGE_BYTES = 100 * 1024 * 1024;

// A2UI の描画は QuestionCard のテストで見る。ここでは回答を渡す口だけにする
const answerText = vi.hoisted(() => ({
  value: '',
  parts: undefined as object[] | undefined,
  finish: undefined as true | undefined,
}));
vi.mock('../QuestionCard/QuestionCard', () => ({
  QuestionCard: ({
    question,
    disabled,
    finishable,
    onAnswer,
  }: {
    question: Question;
    disabled: boolean;
    finishable: boolean;
    onAnswer: (a: object) => void;
  }) => (
    <button
      type="button"
      disabled={disabled}
      data-finishable={finishable}
      onClick={() =>
        onAnswer(
          answerText.parts === undefined
            ? {
                questionId: question.id,
                choices: ['night'],
                text: answerText.value,
                ...(answerText.finish && { finish: true }),
              }
            : { questionId: question.id, choices: [], text: '', parts: answerText.parts },
        )
      }
    >
      {`質問カード:${question.text}`}
    </button>
  ),
}));

const { ApiError, NETWORK_ERROR } =
  await vi.importActual<typeof import('../../lib/api/projects')>('../../lib/api/projects');

const question: Question = {
  id: 'toolu_1',
  text: '時間帯は？',
  options: [{ label: '夜', value: 'night' }],
  multiple: false,
  allowText: true,
  image: false,
};

function project(overrides: Partial<ProjectView> = {}): ProjectView {
  return {
    id: 'p1',
    createdAt: '2026-12-04T00:00:00.000Z',
    updatedAt: '2026-12-04T00:00:00.000Z',
    title: null,
    config: null,
    publishedVersion: 0,
    pendingQuestion: null,
    timeline: [],
    needsRetry: false,
    uploads: [],
    media: [],
    versions: [],
    restoring: null,
    backend: 'api',
    usage: EMPTY_USAGE,
    waiting: false,
    blockedReason: null,
    // 会話も書き出しも無ければ、作った直後（まだ Claude に送っていない）とみなす
    awaitingStart:
      !overrides.timeline?.length && !overrides.publishedVersion && !overrides.pendingQuestion,
    ...overrides,
  };
}

const started = project({
  timeline: [
    { kind: 'assistant', text: 'こんにちは' },
    { kind: 'question', question, answer: null },
  ],
  pendingQuestion: question,
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

const share = {
  status: 'ready' as const,
  url: 'https://10.0.0.2:3000/ar/p1/',
  qr: 'data:image/png;base64,AA',
  secure: true,
};

// 会話の欄のスクロール（jsdom には scrollTo も高さも無い）
let scroll: ReturnType<typeof stubScrollBox>;

beforeEach(() => {
  scroll = stubScrollBox({ scrollHeight: 1000, clientHeight: 300 });
  answerText.value = '';
  answerText.finish = undefined;
  vi.mocked(fetchProject).mockReset();
  vi.mocked(sendMessage).mockReset();
  vi.mocked(uploadImage).mockReset();
  vi.mocked(confirmEdit).mockReset();
  vi.mocked(addImage).mockReset();
  vi.mocked(addMedia).mockReset();
  vi.mocked(fetchShare).mockReset().mockResolvedValue(share);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  scroll.restore();
  // 途中で落ちたテストの偽の時計を、後のテストに持ち越さない
  vi.useRealTimers();
});

describe('ChatScreen', () => {
  const expressions = (item: HTMLElement) =>
    Array.from(item.querySelectorAll('img')).map((img) => img.getAttribute('data-expression'));

  it('AI の発言（返答・質問）の左にだけマスコットを出し、書き出した回の発言はウィンクにする', async () => {
    const answered: Question = { ...question, id: 'toolu_0', text: '雰囲気は？' };
    vi.mocked(fetchProject).mockResolvedValue(
      project({
        publishedVersion: 1,
        timeline: [
          { kind: 'user', text: '作って' },
          { kind: 'assistant', text: 'こんにちは' },
          { kind: 'question', question: answered, answer: '夜' },
          { kind: 'notice', text: 'お知らせ' },
          { kind: 'error', text: 'エラー' },
          { kind: 'assistant', text: 'できました', published: true },
          { kind: 'question', question: answered, answer: null, published: true },
        ],
      }),
    );
    render(<ChatScreen projectId="p1" />);
    await screen.findByText('できました');
    const items = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(items.map(expressions)).toEqual([
      [],
      ['normal'],
      ['normal'],
      [],
      [],
      ['wink'],
      ['wink'],
    ]);
    // アイコンは吹き出しと同じ行（左）に置く
    const row = items[1]?.firstElementChild as HTMLElement;
    expect(row.className).toBe('speaker');
    expect(row.firstElementChild?.tagName).toBe('IMG');
    expect(row.lastElementChild).toHaveTextContent('こんにちは');
  });

  it('書き出し直した発言の下に、変わった所を出す（返答・回答待ちの質問とも）', async () => {
    vi.mocked(fetchProject).mockResolvedValue(
      project({
        publishedVersion: 4,
        timeline: [
          { kind: 'assistant', text: '最初の書き出し', published: true },
          {
            kind: 'assistant',
            text: '直しました',
            published: true,
            changes: ['背景', '物の色（3 個）'],
          },
          { kind: 'assistant', text: 'もう一度書き出しました', published: true, changes: [] },
          { kind: 'question', question, answer: null, published: true, changes: ['タイトル'] },
        ],
        pendingQuestion: question,
      }),
    );
    render(<ChatScreen projectId="p1" />);
    await screen.findByText('直しました');
    const items = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(items.map((item) => item.querySelector('.changes')?.textContent)).toEqual([
      undefined,
      '変わった所: 背景、物の色（3 個）',
      '設定は前の内容と同じです（ページは書き出し直しました）',
      '変わった所: タイトル',
    ]);
  });

  it('回答待ちの質問カード・画像の依頼カードの左にもマスコットを出す', async () => {
    vi.mocked(fetchProject).mockResolvedValue(
      project({
        timeline: [{ kind: 'question', question, answer: null, published: true }],
        pendingQuestion: question,
      }),
    );
    const { unmount } = render(<ChatScreen projectId="p1" />);
    const card = await screen.findByRole('button', { name: '質問カード:時間帯は？' });
    const item = card.closest('li') as HTMLElement;
    expect(expressions(item)).toEqual(['wink']);
    expect(item.querySelector('.speaker > img + .card')).toContainElement(card);
    unmount();

    const imageQuestion: Question = { ...question, id: 'toolu_img', image: true, options: [] };
    vi.mocked(fetchProject).mockResolvedValue(
      project({
        timeline: [{ kind: 'question', question: imageQuestion, answer: null }],
        pendingQuestion: imageQuestion,
      }),
    );
    const { unmount: unmount2 } = render(<ChatScreen projectId="p1" />);
    const imageCard = await screen.findByRole('region', { name: '画像の依頼' });
    expect(expressions(imageCard.closest('li') as HTMLElement)).toEqual(['normal']);
    unmount2();

    vi.mocked(fetchProject).mockResolvedValue(
      project({
        timeline: [{ kind: 'question', question: imageQuestion, answer: null, published: true }],
        pendingQuestion: imageQuestion,
      }),
    );
    render(<ChatScreen projectId="p1" />);
    const winking = await screen.findByRole('region', { name: '画像の依頼' });
    expect(expressions(winking.closest('li') as HTMLElement)).toEqual(['wink']);
  });

  it('返答を待っている間は、考え中のマスコットと「考えています…」を並べて出す', async () => {
    vi.mocked(fetchProject).mockResolvedValue(project({ ...started, waiting: true }));
    render(<ChatScreen projectId="p1" />);
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent(/^考えています…$/);
    expect(status.className).toBe('speaker thinking');
    expect(expressions(status)).toEqual(['thinking']);
    expect(screen.queryByText(/Claude が/)).toBeNull();
  });

  it('返答が 10 秒を過ぎたら目安を足し、終わると消える。次に待つときは、また始めから数える（chat-wait-note.md の R1・R2）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(fetchProject).mockResolvedValue(started);
    const replies = [deferred<ProjectView>(), deferred<ProjectView>()] as const;
    vi.mocked(sendMessage)
      .mockReturnValueOnce(replies[0].promise)
      .mockReturnValueOnce(replies[1].promise);
    render(<ChatScreen projectId="p1" />);
    const send = async () => {
      fireEvent.change(await screen.findByLabelText('メッセージ'), { target: { value: '赤く' } });
      fireEvent.click(screen.getByRole('button', { name: '送信' }));
    };
    const note = /^考えています…長いときは 2 分ほどかかります。/;
    await send();
    expect(await screen.findByRole('status')).toHaveTextContent(/^考えています…$/);
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(screen.getByRole('status')).toHaveTextContent(note);
    await act(async () => replies[0].resolve(started));
    expect(screen.queryByRole('status')).toBeNull();
    await send();
    expect(await screen.findByRole('status')).toHaveTextContent(/^考えています…$/);
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(screen.getByRole('status')).toHaveTextContent(note);
    await act(async () => replies[1].resolve(started));
  });

  it('目安が出た後に送信が失敗したら、目安も消えてエラーの文だけになる（chat-wait-note.md の R2）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(fetchProject).mockResolvedValue(started);
    let fail = (_: unknown) => {};
    vi.mocked(sendMessage).mockReturnValue(
      new Promise((_, reject) => {
        fail = reject;
      }),
    );
    render(<ChatScreen projectId="p1" />);
    fireEvent.change(await screen.findByLabelText('メッセージ'), { target: { value: '赤く' } });
    fireEvent.click(screen.getByRole('button', { name: '送信' }));
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(screen.getByRole('status')).toHaveTextContent('長いときは 2 分ほどかかります');
    await act(async () => fail(new ApiError('サーバーで問題が起きました', 500)));
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent('サーバーで問題が起きました');
  });

  it('待っている途中のプロジェクトを開いても 10 秒で目安が出る。取り直しのたびに数え直さない（chat-wait-note.md の R2）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(fetchProject).mockResolvedValue(project({ ...started, waiting: true }));
    render(<ChatScreen projectId="p1" />);
    expect(await screen.findByRole('status')).toHaveTextContent(/^考えています…$/);
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(vi.mocked(fetchProject).mock.calls.length).toBeGreaterThan(3);
    expect(screen.getByRole('status')).toHaveTextContent('長いときは 2 分ほどかかります');
    vi.mocked(fetchProject).mockResolvedValue(started);
    await act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('作った直後のプロジェクトは会話を始め、返答が来るまで待ち状態にする', async () => {
    vi.mocked(fetchProject).mockResolvedValue(project());
    const reply = deferred<ProjectView>();
    vi.mocked(sendMessage).mockReturnValue(reply.promise);
    render(<ChatScreen projectId="p1" />);
    expect(screen.getByText('読み込み中…')).toBeInTheDocument();
    expect(await screen.findByRole('status')).toHaveTextContent(/^考えています…$/);
    expect(sendMessage).toHaveBeenCalledWith('p1', { kind: 'start' });
    expect(screen.getByRole('button', { name: '画像を添付' })).toBeDisabled();
    expect(screen.getByRole('heading', { name: '無題' })).toBeInTheDocument();
    expect(screen.getByText('設定が決まると、ここにプレビューが出ます')).toBeInTheDocument();

    reply.resolve(started);
    expect(await screen.findByText('こんにちは')).toHaveClass('bubble', 'assistant');
    expect(screen.getByRole('button', { name: '質問カード:時間帯は？' })).toBeEnabled();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('始まっているプロジェクトは続きを表示し、送り直さない', async () => {
    vi.mocked(fetchProject).mockResolvedValue(
      project({
        title: '夜の森',
        publishedVersion: 2,
        timeline: [
          { kind: 'user', text: '夜' },
          { kind: 'question', question: { ...question, id: 'old' }, answer: '夜' },
          {
            kind: 'question',
            question: { ...question, id: 'skipped', text: '飛ばした質問' },
            answer: null,
          },
          { kind: 'notice', text: '360 度画像（4096×2048）をアップロードしました' },
          { kind: 'error', text: '前のエラー' },
        ],
      }),
    );
    render(<ChatScreen projectId="p1" />);
    expect(await screen.findByRole('heading', { name: '夜の森' })).toBeInTheDocument();
    const back = screen.getByRole('link', { name: '一覧へ戻る' });
    expect(back).toHaveAttribute('href', '/');
    expect(back).toHaveAttribute('title', '一覧へ戻る');
    expect(back).toHaveTextContent('');
    for (const [name, title] of [
      ['画像を添付', '画像を添付（落とすか貼り付けても送れます）'],
      ['送信', '送信'],
    ] as const) {
      const button = screen.getByRole('button', { name });
      expect(button).toHaveAttribute('title', title);
      expect(button).toHaveTextContent('');
    }
    expect(screen.getByText('夜')).toHaveClass('bubble', 'user');
    expect(screen.getByText('時間帯は？')).toHaveClass('questionText');
    expect(screen.getByText('時間帯は？').parentElement).toHaveClass('bubble', 'assistant');
    expect(screen.getByText('飛ばした質問').nextSibling).toHaveTextContent(
      '（答えずに先へ進みました）',
    );
    expect(screen.getAllByText('（答えずに先へ進みました）')).toHaveLength(1);
    expect(screen.getByText('360 度画像（4096×2048）をアップロードしました')).toHaveClass('notice');
    expect(screen.getByText('前のエラー')).toHaveClass('timelineError');
    expect(screen.getByTitle('LP のプレビュー')).toHaveAttribute('src', '/ar/p1/?v=2');
    await userEvent.click(await screen.findByRole('button', { name: 'スマホで開く' }));
    expect(screen.getByRole('link', { name: share.url })).toBeInTheDocument();
    expect(fetchShare).toHaveBeenCalledWith('p1', expect.any(AbortSignal));
    expect(sendMessage).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: '再送' })).toBeNull();
  });

  describe('会話の欄のスクロール', () => {
    // 項目はどれも高さ 100。欄の高さ 300 で、n 番目（0 始まり）の項目の先頭は scrollTop = n * 100
    beforeEach(() => stubItemRects(scroll.box, 100));
    const replied = project({
      timeline: [
        ...started.timeline,
        { kind: 'user', text: 'こんばんは' },
        { kind: 'assistant', text: 'どうも' },
      ],
      pendingQuestion: question,
    });
    const timeline = () => screen.getByRole('list', { name: '会話' });
    const sendText = async (text: string) => {
      await userEvent.type(screen.getByLabelText('メッセージ'), text);
      await userEvent.click(screen.getByRole('button', { name: '送信' }));
    };

    it('会話のあるプロジェクトを開くと、最後の項目の先頭を瞬時に出し、返答が足されたら自分の発言を飛ばして返答の先頭へなめらかに送る', async () => {
      vi.mocked(fetchProject).mockResolvedValue(started);
      vi.mocked(sendMessage).mockResolvedValue(replied);
      render(<ChatScreen projectId="p1" />);
      await screen.findByRole('button', { name: '質問カード:時間帯は？' });
      // 最後の項目（1 番目の質問カード）の先頭
      expect(scroll.box.scrollTop).toBe(100);
      expect(scroll.scrollTo).not.toHaveBeenCalled();

      await sendText('こんばんは');
      await screen.findByText('どうも');
      // 2 番目は自分の発言、3 番目が AI の返答
      expect(scroll.scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 300, behavior: 'smooth' });
      expect(scroll.scrollTo.mock.contexts[0]).toBe(timeline());
    });

    it('会話の無いプロジェクトを開いて最初の発言が足されたら、その先頭へ送る', async () => {
      vi.mocked(fetchProject).mockResolvedValue(project());
      const reply = deferred<ProjectView>();
      vi.mocked(sendMessage).mockReturnValue(reply.promise);
      render(<ChatScreen projectId="p1" />);
      expect(await screen.findByRole('status')).toHaveTextContent('考えています…');
      expect(sendMessage).toHaveBeenCalledWith('p1', { kind: 'start' });
      reply.resolve(started);
      await screen.findByText('こんにちは');
      expect(scroll.scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 0, behavior: 'smooth' });
      expect(scroll.scrollTo.mock.contexts[0]).toBe(timeline());
    });

    it('上を読んでいる間に返答が足されても、返答の先頭へ送る', async () => {
      vi.mocked(fetchProject).mockResolvedValue(started);
      const reply = deferred<ProjectView>();
      vi.mocked(sendMessage).mockReturnValue(reply.promise);
      render(<ChatScreen projectId="p1" />);
      await screen.findByRole('button', { name: '質問カード:時間帯は？' });
      await sendText('こんばんは');
      await screen.findByRole('status');
      scroll.box.scrollTop = 0;
      fireEvent.scroll(timeline());
      reply.resolve(replied);
      await screen.findByText('どうも');
      expect(scroll.scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 300, behavior: 'smooth' });
    });

    it('送信が失敗して会話にエラーの項目が足されたときも、その先頭へ送る', async () => {
      vi.mocked(fetchProject).mockResolvedValue(started);
      vi.mocked(sendMessage).mockResolvedValue(
        project({
          timeline: [...started.timeline, { kind: 'error', text: '返答を受け取れませんでした' }],
          needsRetry: true,
        }),
      );
      render(<ChatScreen projectId="p1" />);
      await screen.findByRole('button', { name: '質問カード:時間帯は？' });
      await sendText('こんばんは');
      await screen.findByText('返答を受け取れませんでした');
      expect(scroll.scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 200, behavior: 'smooth' });
    });

    it('処理中の取り直しで項目が足されたら、そのたびに足された項目の先頭へ送り、項目数が変わらなければ動かさない', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const waitingProject = project({ ...started, waiting: true });
      vi.mocked(fetchProject)
        .mockResolvedValueOnce(waitingProject)
        // 項目数が変わらない取り直し
        .mockResolvedValueOnce(waitingProject)
        .mockResolvedValueOnce(
          project({
            ...waitingProject,
            timeline: [...started.timeline, { kind: 'notice', text: '1 つ目' }],
          }),
        )
        .mockResolvedValueOnce(
          project({
            ...started,
            timeline: [
              ...started.timeline,
              { kind: 'notice', text: '1 つ目' },
              { kind: 'notice', text: '2 つ目' },
            ],
          }),
        );
      render(<ChatScreen projectId="p1" />);
      await screen.findByRole('status');
      await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
      await waitFor(() => expect(fetchProject).toHaveBeenCalledTimes(2));
      expect(scroll.scrollTo).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
      await screen.findByText('1 つ目');
      expect(scroll.scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 200, behavior: 'smooth' });

      await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
      await screen.findByText('2 つ目');
      expect(scroll.scrollTo).toHaveBeenCalledTimes(2);
      expect(scroll.scrollTo).toHaveBeenLastCalledWith({ top: 300, behavior: 'smooth' });
      vi.useRealTimers();
    });
  });

  it('開始が断られたプロジェクト（会話はエラーだけ）も、開始を送り直さない', async () => {
    vi.mocked(fetchProject).mockResolvedValue(
      project({ timeline: [{ kind: 'error', text: '断られました' }] }),
    );
    render(<ChatScreen projectId="p1" />);
    expect(await screen.findByText('断られました')).toBeInTheDocument();
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('文を出さずに書き出しだけで始まったプロジェクトも、開始を送り直さない', async () => {
    vi.mocked(fetchProject).mockResolvedValue(project({ publishedVersion: 1, timeline: [] }));
    render(<ChatScreen projectId="p1" />);
    expect(await screen.findByTitle('LP のプレビュー')).toHaveAttribute('src', '/ar/p1/?v=1');
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('例から作った直後は、書き出しと吹き出しがあっても開始を 1 回だけ送り、その間もプレビューを出す', async () => {
    const fromExample = project({
      publishedVersion: 1,
      timeline: [{ kind: 'user', text: '例「夜空の星さがし」から始めます' }],
      awaitingStart: true,
    });
    vi.mocked(fetchProject).mockResolvedValue(fromExample);
    const reply = deferred<ProjectView>();
    vi.mocked(sendMessage).mockReturnValue(reply.promise);
    render(<ChatScreen projectId="p1" />);
    expect(await screen.findByText('例「夜空の星さがし」から始めます')).toBeInTheDocument();
    expect(screen.getByTitle('LP のプレビュー')).toHaveAttribute('src', '/ar/p1/?v=1');
    expect(await screen.findByText('考えています…')).toBeInTheDocument();
    expect(sendMessage).toHaveBeenCalledExactlyOnceWith('p1', { kind: 'start' });
    reply.resolve({
      ...fromExample,
      timeline: [...fromExample.timeline, { kind: 'assistant', text: 'できています' }],
      awaitingStart: false,
    });
    expect(await screen.findByText('できています')).toBeInTheDocument();
    expect(sendMessage).toHaveBeenCalledTimes(1);
  });

  it('作りたいものを書いて作った直後は、書いた文の吹き出しを出し、開始を 1 回だけ送る', async () => {
    const fromIdea = project({
      timeline: [{ kind: 'user', text: '作りたいもの: 夏祭り' }],
      awaitingStart: true,
    });
    vi.mocked(fetchProject).mockResolvedValue(fromIdea);
    vi.mocked(sendMessage).mockResolvedValue({
      ...fromIdea,
      timeline: [...fromIdea.timeline, { kind: 'assistant', text: '夏祭りですね' }],
      awaitingStart: false,
    });
    render(<ChatScreen projectId="p1" />);
    expect(await screen.findByText('夏祭りですね')).toBeInTheDocument();
    expect(screen.getByText('作りたいもの: 夏祭り')).toBeInTheDocument();
    expect(sendMessage).toHaveBeenCalledExactlyOnceWith('p1', { kind: 'start' });
  });

  it('例から作ったプロジェクトを、開始の依頼の処理中に開き直しても、開始を送り直さない', async () => {
    vi.mocked(fetchProject).mockResolvedValue(
      project({
        publishedVersion: 1,
        timeline: [{ kind: 'user', text: '例「夜空の星さがし」から始めます' }],
        awaitingStart: true,
        waiting: true,
      }),
    );
    render(<ChatScreen projectId="p1" />);
    expect(await screen.findByText('考えています…')).toBeInTheDocument();
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('質問に答える', async () => {
    vi.mocked(fetchProject).mockResolvedValue(started);
    vi.mocked(sendMessage).mockResolvedValue(
      project({ timeline: [{ kind: 'user', text: '夜を選んだ' }] }),
    );
    render(<ChatScreen projectId="p1" />);
    await userEvent.click(await screen.findByRole('button', { name: '質問カード:時間帯は？' }));
    expect(sendMessage).toHaveBeenCalledWith('p1', {
      kind: 'answer',
      questionId: 'toolu_1',
      choices: ['night'],
      text: '',
    });
    expect(await screen.findByText('夜を選んだ')).toBeInTheDocument();
  });

  it('「残りはお任せで仕上げる」は、書き出した後の質問にだけ出す（chat-leave-rest.md の R1）', async () => {
    vi.mocked(fetchProject).mockResolvedValue(started);
    const { unmount } = render(<ChatScreen projectId="p1" />);
    const name = '質問カード:時間帯は？';
    expect(await screen.findByRole('button', { name })).toHaveAttribute('data-finishable', 'false');
    unmount();
    vi.mocked(fetchProject).mockResolvedValue({
      ...started,
      config: itConfig,
      publishedVersion: 1,
    });
    render(<ChatScreen projectId="p1" />);
    const card = await screen.findByRole('button', { name });
    expect(card).toHaveAttribute('data-finishable', 'true');
    vi.mocked(sendMessage).mockResolvedValue(started);
    answerText.finish = true;
    answerText.value = 'あ'.repeat(2001);
    await userEvent.click(card);
    expect(await screen.findByRole('alert')).toHaveTextContent('2000 文字以内で書いてください');
    expect(sendMessage).not.toHaveBeenCalled();
    answerText.value = '星も';
    await userEvent.click(card);
    expect(sendMessage).toHaveBeenCalledWith('p1', {
      kind: 'answer',
      questionId: 'toolu_1',
      choices: ['night'],
      text: '星も',
      finish: true,
    });
  });

  it('質問の記述が 2000 文字を超えたら送らずに文言を出す', async () => {
    vi.mocked(fetchProject).mockResolvedValue(started);
    vi.mocked(sendMessage).mockResolvedValue(started);
    render(<ChatScreen projectId="p1" />);
    const card = await screen.findByRole('button', { name: '質問カード:時間帯は？' });
    answerText.value = 'あ'.repeat(2001);
    await userEvent.click(card);
    expect(await screen.findByRole('alert')).toHaveTextContent('2000 文字以内で書いてください');
    expect(sendMessage).not.toHaveBeenCalled();
    answerText.value = 'あ'.repeat(2000);
    await userEvent.click(card);
    await waitFor(() => expect(sendMessage).toHaveBeenCalledTimes(1));
    expect(MAX_TEXT_LENGTH).toBe(2000);
    expect(TEXT_TOO_LONG).toBe('2000 文字以内で書いてください');
    expect(screen.getByLabelText('メッセージ')).toHaveAttribute('maxLength', '2000');
  });

  describe('まとめた質問', () => {
    const bundle: Question = {
      id: 'toolu_b',
      text: 'まず土台を教えてください',
      options: [],
      multiple: false,
      allowText: false,
      image: false,
      parts: [
        { label: '用途', text: '用途は？', options: [], multiple: false, allowText: true },
        { label: '雰囲気', text: '雰囲気は？', options: [], multiple: false, allowText: true },
      ],
    };

    it('答えた後の会話には前置きの文と質問の見出しを出し、回答は行ごとの吹き出しにする', async () => {
      vi.mocked(fetchProject).mockResolvedValue(
        project({
          timeline: [
            { kind: 'question', question: bundle, answer: '用途: 宝探し\n雰囲気: お任せ' },
            { kind: 'user', text: '用途: 宝探し\n雰囲気: お任せ' },
          ],
        }),
      );
      render(<ChatScreen projectId="p1" />);
      const lead = await screen.findByText('まず土台を教えてください');
      expect(lead).toHaveClass('questionText');
      expect(lead.nextSibling).toHaveTextContent('用途 / 雰囲気');
      expect(lead.nextSibling).toHaveClass('meta');
      expect(screen.queryByText('（答えずに先へ進みました）')).toBeNull();
      const bubble = screen.getByText(
        (_, el) => el?.textContent === '用途: 宝探し\n雰囲気: お任せ' && el.tagName === 'P',
      );
      expect(bubble).toHaveClass('bubble', 'user');
    });

    it('答えずに先へ進んだら、見出しの後にそのことを出す', async () => {
      vi.mocked(fetchProject).mockResolvedValue(
        project({ timeline: [{ kind: 'question', question: bundle, answer: null }] }),
      );
      render(<ChatScreen projectId="p1" />);
      const lead = await screen.findByText('まず土台を教えてください');
      expect(lead.nextSibling).toHaveTextContent('用途 / 雰囲気');
      expect(lead.nextSibling?.nextSibling).toHaveTextContent('（答えずに先へ進みました）');
    });

    it('質問ごとの回答を送り、どれかの記述が 2000 文字を超えたら送らない', async () => {
      const asked = project({
        timeline: [{ kind: 'question', question: bundle, answer: null }],
        pendingQuestion: bundle,
      });
      vi.mocked(fetchProject).mockResolvedValue(asked);
      vi.mocked(sendMessage).mockResolvedValue(asked);
      render(<ChatScreen projectId="p1" />);
      const card = await screen.findByRole('button', {
        name: '質問カード:まず土台を教えてください',
      });
      answerText.parts = [
        { choices: [], text: '' },
        { choices: [], text: 'あ'.repeat(2001) },
      ];
      try {
        await userEvent.click(card);
        expect(await screen.findByRole('alert')).toHaveTextContent('2000 文字以内で書いてください');
        expect(sendMessage).not.toHaveBeenCalled();
        answerText.parts = [
          { choices: [], text: '' },
          { choices: [], text: 'あ'.repeat(2000) },
        ];
        await userEvent.click(card);
        await waitFor(() =>
          expect(sendMessage).toHaveBeenCalledWith('p1', {
            kind: 'answer',
            questionId: 'toolu_b',
            choices: [],
            text: '',
            parts: [
              { choices: [], text: '' },
              { choices: [], text: 'あ'.repeat(2000) },
            ],
          }),
        );
      } finally {
        answerText.parts = undefined;
      }
    });
  });

  it('書いて送る。空なら送れない。成功したら入力を消す', async () => {
    vi.mocked(fetchProject).mockResolvedValue(started);
    vi.mocked(sendMessage).mockResolvedValue(started);
    render(<ChatScreen projectId="p1" />);
    const input = await screen.findByLabelText('メッセージ');
    const submit = screen.getByRole('button', { name: '送信' });
    expect(submit).toBeDisabled();
    await userEvent.type(input, '   ');
    expect(submit).toBeDisabled();
    await userEvent.clear(input);
    await userEvent.type(input, ' 森の中にしたい ');
    await userEvent.click(submit);
    expect(sendMessage).toHaveBeenCalledWith('p1', { kind: 'text', text: '森の中にしたい' });
    await waitFor(() => expect(input).toHaveValue(''));
  });

  it('Claude の使用量の合計を出し、返答で増えた値に置き換える', async () => {
    vi.mocked(fetchProject).mockResolvedValue(
      project({
        ...started,
        backend: 'claude-code',
        usage: { ...EMPTY_USAGE, inputTokens: 1_000_000 },
      }),
    );
    vi.mocked(sendMessage).mockResolvedValue(
      project({
        ...started,
        usage: { ...EMPTY_USAGE, inputTokens: 1_000_000, outputTokens: 50_000 },
      }),
    );
    render(<ChatScreen projectId="p1" />);
    await userEvent.click(await screen.findByRole('button', { name: '設定' }));
    const box = screen.getByRole('region', { name: 'Claude の使用量' });
    expect(box).toHaveTextContent('Claude の使用量 $4.00');
    expect(box).toHaveTextContent('API で払った場合の目安です');
    await userEvent.type(screen.getByLabelText('メッセージ'), '森');
    await userEvent.click(screen.getByRole('button', { name: '送信' }));
    await waitFor(() => expect(box).toHaveTextContent('Claude の使用量 $5.00'));
    expect(box).toHaveTextContent('出力50,000 トークン');
    expect(box).not.toHaveTextContent('目安');
  });

  it('空白だけで送信しても何もしない', async () => {
    vi.mocked(fetchProject).mockResolvedValue(started);
    render(<ChatScreen projectId="p1" />);
    const input = await screen.findByLabelText('メッセージ');
    await userEvent.type(input, '  ');
    input.closest('form')?.requestSubmit();
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('送信の失敗は文言を出し、待ち状態から抜け、入力を残す', async () => {
    vi.mocked(fetchProject).mockResolvedValue(started);
    vi.mocked(sendMessage).mockRejectedValue(new ApiError('前の返答を待っています', 409));
    render(<ChatScreen projectId="p1" />);
    const input = await screen.findByLabelText('メッセージ');
    await userEvent.type(input, 'こんにちは');
    await userEvent.click(screen.getByRole('button', { name: '送信' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('前の返答を待っています');
    expect(input).toHaveValue('こんにちは');
    expect(screen.getByRole('button', { name: '送信' })).toBeEnabled();
    expect(console.error).toHaveBeenCalled();
  });

  describe('タブの題名', () => {
    const TITLED = {
      title: '星を見つけよう',
      timeline: [{ kind: 'assistant' as const, text: 'できました' }],
    };

    // すぐに返すと、待っている間の画面が一度も描画されない
    const soon = () => new Promise((resolve) => setTimeout(resolve, 50));
    const reply = (value: ProjectView) => async () => {
      await soon();
      return value;
    };
    const refuse = (message: string, status: number) => async () => {
      await soon();
      throw new ApiError(message, status);
    };

    beforeEach(() => {
      document.title = 'chat-ar-generator';
      vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    });

    it('待っている間と、隠れている間に返答が届いたことを出し、離れたら元に戻す', async () => {
      vi.mocked(fetchProject).mockResolvedValue(project(TITLED));
      const answer = deferred<ProjectView>();
      vi.mocked(sendMessage).mockReturnValue(answer.promise);
      const { unmount } = render(<ChatScreen projectId="p1" />);
      expect(document.title).toBe('chat-ar-generator');
      await userEvent.type(await screen.findByLabelText('メッセージ'), '夜にして');
      expect(document.title).toBe('星を見つけよう | chat-ar-generator');
      await userEvent.click(screen.getByRole('button', { name: '送信' }));
      expect(document.title).toBe('考え中… 星を見つけよう | chat-ar-generator');
      answer.resolve(project(TITLED));
      await waitFor(() =>
        expect(document.title).toBe('● 返答あり 星を見つけよう | chat-ar-generator'),
      );
      unmount();
      expect(document.title).toBe('chat-ar-generator');
    });

    it('作った直後のプロジェクトを裏で開いて、最初の質問が届いたら知らせる', async () => {
      vi.mocked(fetchProject).mockResolvedValue(project());
      const answer = deferred<ProjectView>();
      vi.mocked(sendMessage).mockReturnValue(answer.promise);
      render(<ChatScreen projectId="p1" />);
      await waitFor(() => expect(document.title).toBe('考え中… 無題 | chat-ar-generator'));
      answer.resolve(started);
      await waitFor(() => expect(document.title).toBe('● 質問あり 無題 | chat-ar-generator'));
    });

    it('通信の失敗と、再送が要る失敗は「要確認」にする', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.mocked(fetchProject).mockResolvedValue(project({ ...TITLED, pendingQuestion: question }));
      vi.mocked(sendMessage).mockImplementationOnce(refuse('混み合っています', 500));
      render(<ChatScreen projectId="p1" />);
      await userEvent.type(await screen.findByLabelText('メッセージ'), '夜にして');
      await userEvent.click(screen.getByRole('button', { name: '送信' }));
      await screen.findByText('混み合っています');
      await waitFor(() =>
        expect(document.title).toBe('● 要確認 星を見つけよう | chat-ar-generator'),
      );
      vi.mocked(sendMessage).mockImplementationOnce(
        reply(project({ ...TITLED, needsRetry: true })),
      );
      await userEvent.click(screen.getByRole('button', { name: '送信' }));
      expect(document.title).toBe('考え中… 星を見つけよう | chat-ar-generator');
      await screen.findByRole('button', { name: '再送' });
      await waitFor(() =>
        expect(document.title).toBe('● 要確認 星を見つけよう | chat-ar-generator'),
      );
    });

    it('Claude が依頼を断った回（再送は出ない）も「要確認」にし、次の返答では「返答あり」に戻る', async () => {
      vi.mocked(fetchProject).mockResolvedValue(project(TITLED));
      const refused = project({
        ...TITLED,
        timeline: [...TITLED.timeline, { kind: 'error', text: '応えられませんでした' }],
      });
      vi.mocked(sendMessage).mockImplementationOnce(reply(refused));
      render(<ChatScreen projectId="p1" />);
      await userEvent.type(await screen.findByLabelText('メッセージ'), '夜にして');
      await userEvent.click(screen.getByRole('button', { name: '送信' }));
      await screen.findByText('応えられませんでした');
      await waitFor(() =>
        expect(document.title).toBe('● 要確認 星を見つけよう | chat-ar-generator'),
      );
      const answered = project({
        ...TITLED,
        timeline: [...refused.timeline, { kind: 'assistant', text: '夜にしました' }],
      });
      vi.mocked(sendMessage).mockImplementationOnce(reply(answered));
      await userEvent.type(screen.getByLabelText('メッセージ'), '星を増やして');
      await userEvent.click(screen.getByRole('button', { name: '送信' }));
      await screen.findByText('夜にしました');
      await waitFor(() =>
        expect(document.title).toBe('● 返答あり 星を見つけよう | chat-ar-generator'),
      );
    });

    it('開き直す前に送った依頼を待っている間も「考え中」にし、終わったら知らせる', async () => {
      vi.mocked(fetchProject)
        .mockResolvedValueOnce(project({ ...TITLED, waiting: true }))
        .mockResolvedValue(project(TITLED));
      render(<ChatScreen projectId="p1" />);
      await waitFor(() =>
        expect(document.title).toBe('考え中… 星を見つけよう | chat-ar-generator'),
      );
      await waitFor(
        () => expect(document.title).toBe('● 返答あり 星を見つけよう | chat-ar-generator'),
        { timeout: POLL_INTERVAL_MS + 1000 },
      );
    });

    describe('前の内容に戻す', () => {
      const versions = [2, 1].map((version) => ({
        version,
        savedAt: '2026-12-04T00:00:00.000Z',
        label: '例から始めます',
      }));
      const two = { ...TITLED, config: editConfig, publishedVersion: 2, versions };

      async function restoreFirst() {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        render(<ChatScreen projectId="p1" />);
        await userEvent.click(await screen.findByRole('button', { name: '前の内容に戻す' }));
        await userEvent.click(screen.getByRole('button', { name: 'バージョン 1 に戻す' }));
      }

      it('断られたら「要確認」にする', async () => {
        vi.mocked(fetchProject).mockResolvedValue(project(two));
        vi.mocked(restoreVersion).mockImplementation(refuse('戻せません', 500));
        await restoreFirst();
        await waitFor(() =>
          expect(document.title).toBe('● 要確認 星を見つけよう | chat-ar-generator'),
        );
      });

      it('応答が切れた後にサーバーが失敗して戻っていなければ「要確認」にする', async () => {
        vi.mocked(fetchProject)
          .mockResolvedValueOnce(project(two))
          .mockResolvedValueOnce(project({ ...two, waiting: true, restoring: 1 }))
          .mockResolvedValue(project(two));
        vi.mocked(restoreVersion).mockRejectedValue(new ApiError(NETWORK_ERROR, null));
        await restoreFirst();
        await waitFor(
          () => expect(document.title).toBe('● 要確認 星を見つけよう | chat-ar-generator'),
          { timeout: POLL_INTERVAL_MS + 1000 },
        );
        expect(screen.getByText(RESTORE_FAILED)).toBeInTheDocument();
      });
    });

    it.each([
      [404, 'プロジェクトが見つかりません'],
      [422, 'このプロジェクトは読み込めません'],
      [500, '混み合っています'],
    ])('読み込みが %i で失敗したら、題名を変えない', async (status, text) => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.mocked(fetchProject).mockRejectedValue(new ApiError('混み合っています', status));
      render(<ChatScreen projectId="p1" />);
      await screen.findByText(text);
      expect(document.title).toBe('chat-ar-generator');
    });

    it('再送で、文を足さずに書き出して終わったら、前の失敗が会話の最後に残っていても「返答あり」にする', async () => {
      const timeline = [...TITLED.timeline, { kind: 'error' as const, text: '失敗しました' }];
      vi.mocked(fetchProject).mockResolvedValue(project({ ...TITLED, timeline, needsRetry: true }));
      vi.mocked(sendMessage).mockImplementation(
        reply(project({ ...TITLED, timeline, publishedVersion: 1 })),
      );
      render(<ChatScreen projectId="p1" />);
      await userEvent.click(await screen.findByRole('button', { name: '再送' }));
      await waitFor(() =>
        expect(document.title).toBe('● 返答あり 星を見つけよう | chat-ar-generator'),
      );
    });

    it('編集の確定を断られたときも「要確認」にし、閉じた後の返答では「返答あり」に戻る', async () => {
      stubMatchMedia(true);
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.mocked(fetchProject).mockResolvedValue(
        project({ ...TITLED, config: editConfig, publishedVersion: 1, uploads: editUploads }),
      );
      vi.mocked(confirmEdit).mockImplementation(refuse('確定できません', 409));
      render(<ChatScreen projectId="p1" />);
      await userEvent.click(await screen.findByRole('button', { name: 'LP を編集' }));
      await userEvent.selectOptions(screen.getByLabelText('揃え'), 'left');
      await userEvent.click(screen.getByRole('button', { name: '確定' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('確定できません');
      await waitFor(() =>
        expect(document.title).toBe('● 要確認 星を見つけよう | chat-ar-generator'),
      );
      await userEvent.click(screen.getByRole('button', { name: '閉じる' }));
      await userEvent.click(screen.getByRole('button', { name: '捨てる' }));
      vi.mocked(sendMessage).mockImplementation(reply(project(TITLED)));
      await userEvent.type(screen.getByLabelText('メッセージ'), '夜にして');
      await userEvent.click(screen.getByRole('button', { name: '送信' }));
      await waitFor(() =>
        expect(document.title).toBe('● 返答あり 星を見つけよう | chat-ar-generator'),
      );
    });
  });

  it('409 を受けて、サーバーがまだ前の依頼を処理していれば待ち状態に戻す', async () => {
    vi.mocked(fetchProject)
      .mockResolvedValueOnce(started)
      .mockResolvedValueOnce(project({ ...started, waiting: true }));
    vi.mocked(sendMessage).mockRejectedValue(new ApiError('前の返答を待っています', 409));
    render(<ChatScreen projectId="p1" />);
    const input = await screen.findByLabelText('メッセージ');
    await userEvent.type(input, 'こんにちは');
    await userEvent.click(screen.getByRole('button', { name: '送信' }));
    expect(await screen.findByRole('status')).toHaveTextContent(/^考えています…$/);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: '送信' })).toBeDisabled();
    expect(fetchProject).toHaveBeenLastCalledWith('p1', expect.any(AbortSignal));
  });

  it('409 の後の取り直しにも失敗したら、元の文言を出す', async () => {
    const cause = new Error('refetch failed');
    vi.mocked(fetchProject).mockResolvedValueOnce(started).mockRejectedValueOnce(cause);
    vi.mocked(sendMessage).mockRejectedValue(new ApiError('前の返答を待っています', 409));
    render(<ChatScreen projectId="p1" />);
    const input = await screen.findByLabelText('メッセージ');
    await userEvent.type(input, 'こんにちは');
    await userEvent.click(screen.getByRole('button', { name: '送信' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('前の返答を待っています');
    expect(console.error).toHaveBeenCalledWith(cause);
  });

  it('別のタブで答えた質問に答えたら（400）、文言を出して最新の会話を取り直す', async () => {
    const next = project({
      timeline: [
        { kind: 'question', question, answer: '夜' },
        { kind: 'assistant', text: '次はオブジェクトです' },
      ],
    });
    vi.mocked(fetchProject).mockResolvedValueOnce(started).mockResolvedValueOnce(next);
    vi.mocked(sendMessage).mockRejectedValue(new ApiError('この質問にはもう答えられません', 400));
    render(<ChatScreen projectId="p1" />);
    const input = await screen.findByLabelText('メッセージ');
    await userEvent.type(input, 'こんにちは');
    await userEvent.click(screen.getByRole('button', { name: '送信' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('この質問にはもう答えられません');
    expect(screen.getByText('次はオブジェクトです')).toBeVisible();
    expect(fetchProject).toHaveBeenCalledTimes(2);
  });

  it('400・409 以外の失敗では取り直さない', async () => {
    vi.mocked(fetchProject).mockResolvedValue(started);
    vi.mocked(sendMessage).mockRejectedValue(new ApiError('サーバーで問題が起きました', 500));
    render(<ChatScreen projectId="p1" />);
    const input = await screen.findByLabelText('メッセージ');
    await userEvent.type(input, 'こんにちは');
    await userEvent.click(screen.getByRole('button', { name: '送信' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/^サーバーで問題が起きました$/);
    expect(fetchProject).toHaveBeenCalledTimes(1);
    expect(input).toHaveValue('こんにちは');
  });

  describe('前の内容に戻す', () => {
    const version = (n: number) => ({
      version: n,
      savedAt: '2026-12-23T01:00:00.000Z',
      label: `発言 ${n}`,
    });
    const before = project({
      config: editConfig,
      publishedVersion: 2,
      uploads: editUploads,
      versions: [version(2), version(1)],
      timeline: [{ kind: 'assistant', text: '直しました' }],
    });
    const after = {
      ...before,
      publishedVersion: 3,
      versions: [version(3), ...before.versions],
      timeline: [
        ...before.timeline,
        { kind: 'user' as const, text: 'バージョン 1 に戻しました' },
        { kind: 'assistant' as const, text: '戻しました' },
      ],
    };
    const button = (n: number) => screen.getByRole('button', { name: `バージョン ${n} に戻す` });

    async function open(initial = before) {
      vi.mocked(restoreVersion).mockReset();
      vi.mocked(fetchProject).mockResolvedValueOnce(initial);
      render(<ChatScreen projectId="p1" />);
      await userEvent.click(await screen.findByRole('button', { name: '前の内容に戻す' }));
    }

    describe('この変更を元に戻す', () => {
      const changed: ProjectView = {
        ...before,
        versions: [version(2), version(1)],
        timeline: [
          { kind: 'user', text: '夕方にして' },
          { kind: 'assistant', text: '夕方にしました', published: true, changes: ['背景'] },
        ],
      };
      const restored = { ...version(3), label: 'バージョン 1 に戻しました' };
      const undone: ProjectView = {
        ...after,
        versions: [restored, version(2), version(1)],
        timeline: [...changed.timeline, ...after.timeline.slice(1)],
      };
      const undo = () => screen.getByRole('button', { name: 'この変更を元に戻す' });

      async function show(initial: ProjectView) {
        vi.mocked(restoreVersion).mockReset();
        vi.mocked(fetchProject).mockResolvedValueOnce(initial);
        render(<ChatScreen projectId="p1" />);
        await screen.findByRole('list', { name: '会話' });
      }

      it('いちばん新しい返答の下のボタンで 1 つ前の版に戻し、待つ間は押せず、戻すと消える', async () => {
        const reply = deferred<ProjectView>();
        await show(changed);
        expect(undo().closest('li')).toHaveTextContent('変わった所: 背景');
        vi.mocked(restoreVersion).mockReturnValueOnce(reply.promise);
        await userEvent.dblClick(undo());
        expect(restoreVersion).toHaveBeenCalledExactlyOnceWith('p1', 1, 2);
        expect(undo()).toBeDisabled();
        expect(screen.getByRole('status')).toHaveTextContent('考えています…');
        reply.resolve({ ...after, timeline: [...changed.timeline, ...after.timeline.slice(1)] });
        expect(await screen.findByText('バージョン 1 に戻しました')).toHaveClass('user');
        expect(screen.queryByRole('button', { name: 'この変更を元に戻す' })).toBeNull();
        expect(screen.getByText('変わった所: 背景')).toBeInTheDocument();
      });

      it('断られたら「前の内容に戻す」の欄を開いて理由を出す', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        await show(changed);
        vi.mocked(restoreVersion).mockRejectedValueOnce(new ApiError('戻せません', 400));
        vi.mocked(fetchProject).mockResolvedValueOnce(changed);
        await userEvent.click(undo());
        const alert = await screen.findByRole('alert');
        expect(alert).toHaveTextContent('戻せません');
        expect(screen.getByRole('region', { name: '前の内容に戻す' })).toContainElement(alert);
        expect(undo()).toBeEnabled();
      });

      it('質問で終わった回は、質問のカードの下に出す。前の回には変わった所だけが残る', async () => {
        await show({
          ...changed,
          publishedVersion: 3,
          versions: [version(3), version(2), version(1)],
          timeline: [
            ...changed.timeline,
            { kind: 'user', text: '明るくして' },
            { kind: 'question', question, answer: null, published: true, changes: ['物の色'] },
          ],
          pendingQuestion: question,
        });
        expect(screen.getByText('変わった所: 背景')).toBeInTheDocument();
        expect(undo().closest('li')).toHaveTextContent('変わった所: 物の色');
        vi.mocked(restoreVersion).mockResolvedValueOnce(after);
        await userEvent.click(undo());
        expect(restoreVersion).toHaveBeenCalledExactlyOnceWith('p1', 2, 3);
      });

      it('別のタブの手の編集で版が進んでいたら、返答待ちの間でも、押し直さずに版を選ぶよう伝える', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        await show(changed);
        vi.mocked(restoreVersion).mockRejectedValueOnce(
          new ApiError('前の返答を待っています', 409),
        );
        vi.mocked(fetchProject).mockResolvedValue({
          ...changed,
          waiting: true,
          publishedVersion: 3,
          versions: [version(3), ...changed.versions],
          timeline: [...changed.timeline, { kind: 'user', text: 'LP を手で編集しました' }],
        });
        await userEvent.click(undo());
        expect(await screen.findByRole('alert')).toHaveTextContent(
          'この後に内容が変わったため、戻しませんでした。戻す版を選んでください',
        );
        expect(screen.queryByRole('button', { name: 'この変更を元に戻す' })).toBeNull();
      });

      it.each([
        ['断られた', new ApiError('前の返答を待っています', 409)],
        ['応答が届かなかった', new ApiError(NETWORK_ERROR, null)],
      ])(
        '別のタブの依頼を待っていて%sら、押し直しではなく、終わってから版を選ぶよう伝える',
        async (_, cause) => {
          vi.spyOn(console, 'error').mockImplementation(() => {});
          await show(changed);
          vi.useFakeTimers({ shouldAdvanceTime: true });
          vi.mocked(restoreVersion).mockRejectedValueOnce(cause);
          vi.mocked(fetchProject).mockResolvedValue({ ...changed, waiting: true });
          fireEvent.click(undo());
          await act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS));
          expect(screen.getByRole('alert')).toHaveTextContent(
            '前の返答を待っているため、戻しませんでした。終わってから、戻す版を選んでください',
          );
        },
      );

      it.each([
        ['断られた', new ApiError('前の返答を待っています', 409)],
        ['応答が届かなかった', new ApiError(NETWORK_ERROR, null)],
      ])(
        '%s後に取り直して版が進んでいたら、待ちが終わっていても、内容が変わったと伝える',
        async (_, cause) => {
          vi.spyOn(console, 'error').mockImplementation(() => {});
          await show(changed);
          vi.useFakeTimers({ shouldAdvanceTime: true });
          vi.mocked(restoreVersion).mockRejectedValueOnce(cause);
          vi.mocked(fetchProject).mockResolvedValue({
            ...changed,
            publishedVersion: 3,
            versions: [version(3), ...changed.versions],
            timeline: [
              ...changed.timeline,
              { kind: 'user', text: '明るくして' },
              { kind: 'assistant', text: '明るくしました', published: true, changes: ['物の色'] },
            ],
          });
          fireEvent.click(undo());
          await act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS));
          expect(screen.getByRole('alert')).toHaveTextContent(
            'この後に内容が変わったため、戻しませんでした。戻す版を選んでください',
          );
        },
      );

      it('応答も取り直しも届かなかった後に押し直し、もう戻っていたら、エラーにしない', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        await show(changed);
        vi.mocked(restoreVersion).mockRejectedValueOnce(new ApiError(NETWORK_ERROR, null));
        vi.mocked(fetchProject).mockRejectedValueOnce(new ApiError(NETWORK_ERROR, null));
        await userEvent.click(undo());
        expect(await screen.findByRole('alert')).toHaveTextContent(NETWORK_ERROR);
        vi.mocked(restoreVersion).mockRejectedValueOnce(new ApiError('変わりました', 409));
        vi.mocked(fetchProject).mockResolvedValueOnce(undone);
        await userEvent.click(undo());
        expect(await screen.findByText('戻しました')).toBeInTheDocument();
        expect(screen.queryByRole('alert')).toBeNull();
      });

      it.each([
        ['断られた', new ApiError('変わりました', 409)],
        ['応答が届かなかった', new ApiError(NETWORK_ERROR, null)],
      ])(
        '同じ版に戻した後に別の変更（画像の添付など）が入っていて%sら、戻していないと伝える',
        async (_, cause) => {
          vi.spyOn(console, 'error').mockImplementation(() => {});
          await show(changed);
          vi.useFakeTimers({ shouldAdvanceTime: true });
          vi.mocked(restoreVersion).mockRejectedValueOnce(cause);
          vi.mocked(fetchProject).mockResolvedValue({
            ...undone,
            publishedVersion: 4,
            versions: [version(4), ...undone.versions],
            timeline: [...undone.timeline, { kind: 'notice', text: '画像を受け取りました' }],
          });
          fireEvent.click(undo());
          await act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS));
          expect(screen.getByRole('alert')).toHaveTextContent(
            'この後に内容が変わったため、戻しませんでした',
          );
        },
      );

      it('応答が届かず、戻した返答の中で Claude も書き出し直していたら、その後に発言が入っていても、戻ったものとして扱う', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        await show(changed);
        vi.mocked(restoreVersion).mockRejectedValueOnce(new ApiError(NETWORK_ERROR, null));
        vi.mocked(fetchProject).mockResolvedValueOnce({
          ...undone,
          publishedVersion: 4,
          versions: [{ ...restored, version: 4 }, ...undone.versions],
          timeline: [...undone.timeline, { kind: 'user', text: 'これは何?' }],
        });
        await userEvent.click(undo());
        expect(await screen.findByText('戻しました')).toBeInTheDocument();
        expect(screen.queryByRole('alert')).toBeNull();
      });

      it('戻した後に、書き出しの無い発言だけが入っていたら、戻ったものとして扱う', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        await show(changed);
        vi.mocked(restoreVersion).mockRejectedValueOnce(new ApiError('変わりました', 409));
        vi.mocked(fetchProject).mockResolvedValueOnce({
          ...undone,
          timeline: [...undone.timeline, { kind: 'user', text: 'これは何?' }],
        });
        await userEvent.click(undo());
        expect(await screen.findByText('これは何?')).toBeInTheDocument();
        await waitFor(() => expect(screen.getByLabelText('メッセージ')).toBeEnabled());
        expect(screen.queryByRole('alert')).toBeNull();
      });

      it('2 回目の取り直しに失敗しても、1 回目で版が進んでいたら、押し直しを勧めない', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        await show(changed);
        vi.useFakeTimers({ shouldAdvanceTime: true });
        vi.mocked(restoreVersion).mockRejectedValueOnce(new ApiError(NETWORK_ERROR, null));
        vi.mocked(fetchProject)
          .mockResolvedValueOnce({
            ...changed,
            publishedVersion: 3,
            versions: [version(3), ...changed.versions],
          })
          .mockRejectedValueOnce(new ApiError(NETWORK_ERROR, null));
        fireEvent.click(undo());
        await act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS));
        expect(screen.getByRole('alert')).toHaveTextContent(
          'この後に内容が変わったため、戻しませんでした',
        );
      });

      it('思わぬ失敗では、その文を出す', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        await show(changed);
        vi.mocked(restoreVersion).mockRejectedValueOnce(new Error('想定外です'));
        await userEvent.click(undo());
        expect(await screen.findByRole('alert')).toHaveTextContent('想定外です');
      });

      it('断られた理由が版そのものにあるときは、別の依頼が処理中でも、その理由を出す', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        await show(changed);
        vi.mocked(restoreVersion).mockRejectedValueOnce(new ApiError('決まりに合いません', 400));
        vi.mocked(fetchProject).mockResolvedValue({ ...changed, waiting: true });
        await userEvent.click(undo());
        expect(await screen.findByRole('alert')).toHaveTextContent('決まりに合いません');
      });

      it.each([
        ['進んでいなければ、もう一度試すよう', 2, '戻せませんでした。もう一度お試しください'],
        [
          '進んでいたら、内容が変わったと',
          3,
          'この後に内容が変わったため、戻しませんでした。戻す版を選んでください',
        ],
      ])(
        '待っている間にサーバーが失敗したとき、版が%s伝える',
        async (_, publishedVersion, message) => {
          vi.spyOn(console, 'error').mockImplementation(() => {});
          await show(changed);
          vi.useFakeTimers({ shouldAdvanceTime: true });
          vi.mocked(restoreVersion).mockRejectedValueOnce(new ApiError(NETWORK_ERROR, null));
          vi.mocked(fetchProject)
            .mockResolvedValueOnce({ ...changed, waiting: true, restoring: 1 })
            .mockResolvedValue({ ...changed, publishedVersion });
          fireEvent.click(undo());
          // 1 回目で待ち状態になり、画面の描画の後に始まる取り直しを 2 回目で進める
          await act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS));
          await act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS));
          expect(screen.getByRole('alert')).toHaveTextContent(message);
        },
      );

      it('別のタブの依頼を待っている間は押せない', async () => {
        await show({ ...changed, waiting: true });
        expect(undo()).toBeDisabled();
      });

      it('続けられないプロジェクトでは押せない。戻す先が無ければ出ない', async () => {
        await show({ ...changed, blockedReason: '別の経路で作りました' });
        expect(undo()).toBeDisabled();
        cleanup();
        await show({ ...changed, versions: [version(2)] });
        expect(screen.queryByRole('button', { name: 'この変更を元に戻す' })).toBeNull();
      });
    });

    it('前の作りで書き出した AR には、書き出し直すまで、何が変わるかを出しておく', async () => {
      const note = '体験は、カメラの映像ではなく 360 度の背景から始まります。';
      await open({ ...before, versions: [{ ...version(2), note }, version(1)] });
      expect(
        screen.getByText(`この AR は前の作りです。次に書き出すと、次のように変わります。${note}`),
      ).toBeInTheDocument();
      vi.mocked(restoreVersion).mockResolvedValueOnce({
        ...after,
        versions: [version(3), { ...version(2), note }, version(1)],
      });
      await userEvent.click(button(1));
      await screen.findByText('バージョン 1 に戻しました');
      expect(screen.queryByText(/^この AR は前の作りです/)).toBeNull();
      expect(screen.getByText(`戻すと変わる所: ${note}`)).toBeInTheDocument();
    });

    it('戻している間は押せず、終わればプレビュー・一覧・会話を新しくする', async () => {
      const reply = deferred<ProjectView>();
      await open();
      vi.mocked(restoreVersion).mockReturnValueOnce(reply.promise);
      await userEvent.click(button(1));
      expect(restoreVersion).toHaveBeenCalledExactlyOnceWith('p1', 1, undefined);
      expect(button(1)).toBeDisabled();
      expect(screen.getByText('戻しています…')).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent('考えています…');
      reply.resolve(after);
      expect(await screen.findByText('バージョン 1 に戻しました')).toHaveClass('user');
      expect(screen.getByTitle('LP のプレビュー')).toHaveAttribute('src', '/ar/p1/?v=3');
      expect(button(2)).toBeEnabled();
      expect(screen.queryByText('戻しています…')).toBeNull();
      expect(screen.queryByRole('button', { name: 'バージョン 3 に戻す' })).toBeNull();
    });

    it('断られたら理由を「前の内容に戻す」の所に出し、最新に取り直す。次の送信では消える', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await open();
      vi.mocked(restoreVersion).mockRejectedValueOnce(new ApiError('もう残っていません', 400));
      vi.mocked(fetchProject).mockResolvedValueOnce({ ...before, versions: [version(2)] });
      await userEvent.click(button(1));
      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('もう残っていません');
      expect(screen.getByRole('region', { name: '前の内容に戻す' })).toContainElement(alert);
      expect(screen.queryByRole('button', { name: '前の内容に戻す' })).toBeNull();
      // チャットの送信の失敗は、チャットに出す
      vi.mocked(sendMessage).mockRejectedValueOnce(new ApiError('送れません', 500));
      await userEvent.type(screen.getByLabelText('メッセージ'), '森');
      await userEvent.click(screen.getByRole('button', { name: '送信' }));
      const chat = screen.getByRole('region', { name: 'チャット' });
      expect(await within(chat).findByRole('alert')).toHaveTextContent('送れません');
      expect(screen.getAllByRole('alert')).toHaveLength(1);
    });

    it('応答が届かなくても、取り直して戻っていれば、そのまま結果を出す', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await open();
      vi.mocked(restoreVersion).mockRejectedValueOnce(new ApiError(NETWORK_ERROR, null));
      vi.mocked(fetchProject).mockResolvedValueOnce(after);
      await userEvent.click(button(1));
      expect(await screen.findByText('戻しました')).toBeInTheDocument();
      expect(screen.queryByRole('alert')).toBeNull();
      expect(restoreVersion).toHaveBeenCalledTimes(1);
    });

    it('応答が届かず、取り直してもまだ処理中なら、終わるまで「戻しています…」を出し続ける', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await open();
      vi.mocked(restoreVersion).mockRejectedValueOnce(new ApiError(NETWORK_ERROR, null));
      vi.mocked(fetchProject).mockResolvedValueOnce({ ...before, waiting: true, restoring: 1 });
      await userEvent.click(button(1));
      // 書き出している間は、まだ会話に吹き出しが無い
      await waitFor(() => expect(fetchProject).toHaveBeenCalledTimes(2));
      expect(await screen.findByText('戻しています…')).toBeInTheDocument();
      expect(screen.queryByRole('alert')).toBeNull();
      expect(button(1)).toBeDisabled();
    });

    it('戻した後に手の編集を確定しても、「戻しています…」は出さない', async () => {
      stubMatchMedia(true);
      await open();
      vi.mocked(restoreVersion).mockResolvedValueOnce(after);
      await userEvent.click(button(1));
      await screen.findByText('バージョン 1 に戻しました');
      vi.mocked(confirmEdit).mockReturnValueOnce(deferred<ProjectView>().promise);
      await userEvent.click(screen.getByRole('button', { name: 'LP を編集' }));
      await userEvent.selectOptions(screen.getByLabelText('揃え'), 'left');
      await userEvent.click(screen.getByRole('button', { name: '確定' }));
      expect(screen.getByRole('status')).toHaveTextContent('考えています…');
      expect(screen.queryByText('戻しています…')).toBeNull();
    });

    it('別のタブの返答待ちで断られたら、戻していると見せず、終わったら押し直すように出す', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await open();
      vi.mocked(restoreVersion).mockRejectedValueOnce(new ApiError('前の返答を待っています', 409));
      vi.mocked(fetchProject).mockResolvedValueOnce({ ...before, waiting: true });
      await userEvent.click(button(1));
      expect(await screen.findByRole('alert')).toHaveTextContent(
        '前の返答を待っているため、戻しませんでした。終わってから、もう一度押してください',
      );
      expect(screen.queryByText('戻しています…')).toBeNull();
      expect(button(1)).toBeDisabled();
    });

    it('戻せない版を断られたときに、ちょうど別の依頼が処理中でも、本当の理由を出す', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await open();
      vi.mocked(restoreVersion).mockRejectedValueOnce(new ApiError('もう残っていません', 400));
      vi.mocked(fetchProject).mockResolvedValueOnce({ ...before, waiting: true });
      await userEvent.click(button(1));
      expect(await screen.findByRole('alert')).toHaveTextContent(/^もう残っていません$/);
      expect(screen.queryByText('戻しています…')).toBeNull();
    });

    it('前に押した分が届いていて処理中のところへ押し直したら、断られても戻している途中と見せる', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await open();
      vi.mocked(restoreVersion).mockRejectedValueOnce(new ApiError(NETWORK_ERROR, null));
      vi.mocked(fetchProject).mockRejectedValueOnce(new ApiError(NETWORK_ERROR, null));
      await userEvent.click(button(1));
      expect(await screen.findByRole('alert')).toHaveTextContent(NETWORK_ERROR);
      vi.mocked(restoreVersion).mockRejectedValueOnce(new ApiError('前の返答を待っています', 409));
      vi.mocked(fetchProject).mockResolvedValueOnce({ ...before, waiting: true, restoring: 1 });
      await userEvent.click(button(1));
      await waitFor(() => expect(fetchProject).toHaveBeenCalledTimes(3));
      expect(screen.getByText('戻しています…')).toBeInTheDocument();
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('同じ版に戻し終わった後の、別の依頼の返答を待っているだけなら、断られたと出す', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await open();
      vi.mocked(restoreVersion).mockRejectedValueOnce(new ApiError('前の返答を待っています', 409));
      vi.mocked(fetchProject).mockResolvedValueOnce({
        ...after,
        waiting: true,
      });
      await userEvent.click(button(1));
      expect(await screen.findByRole('alert')).toHaveTextContent(RESTORE_REFUSED);
      expect(screen.queryByText('戻しています…')).toBeNull();
    });

    it('戻している途中で開き直しても、「戻しています…」を出す', async () => {
      await open({ ...before, waiting: true, restoring: 1 });
      expect(screen.getByText('戻しています…')).toBeInTheDocument();
      expect(button(1)).toBeDisabled();
    });

    describe('応答が届かず、取り直しながら終わるのを待つとき', () => {
      beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
      afterEach(() => vi.useRealTimers());

      async function lost(finished: ProjectView, close = false) {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        await open();
        vi.mocked(restoreVersion).mockRejectedValueOnce(new ApiError(NETWORK_ERROR, null));
        vi.mocked(fetchProject)
          .mockResolvedValueOnce({ ...before, waiting: true, restoring: 1 })
          .mockResolvedValue(finished);
        await userEvent.click(button(1));
        expect(await screen.findByText('戻しています…')).toBeInTheDocument();
        expect(screen.queryByRole('alert')).toBeNull();
        if (close) await userEvent.click(screen.getByRole('button', { name: '閉じる' }));
        await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
        await waitFor(() => expect(screen.queryByText('戻しています…')).toBeNull());
      }

      it('サーバーが戻し終えていれば、結果だけを出す', async () => {
        await lost(after);
        expect(screen.getByText('バージョン 1 に戻しました')).toBeInTheDocument();
        expect(screen.queryByRole('alert')).toBeNull();
      });

      it('サーバーが途中で失敗して戻っていなければ、戻せなかったと出す', async () => {
        await lost(before, true);
        const alert = await screen.findByRole('alert');
        expect(alert).toHaveTextContent(RESTORE_FAILED);
        expect(alert).toBeVisible();
        expect(button(1)).toBeEnabled();
      });
    });

    it('戻し終わった後の別の依頼の返答待ちでは、「戻しています…」を出さない', async () => {
      await open({ ...after, waiting: true });
      expect(screen.queryByText('戻しています…')).toBeNull();
    });

    it('続けられないプロジェクトでは押せない', async () => {
      await open({ ...before, blockedReason: '続けられません' });
      expect(button(1)).toBeDisabled();
    });
  });

  describe('時間切れ・通信断の後の取り直し', () => {
    // 画面側の時間切れ・通信断は、HTTP の応答が無い ApiError（status が null）になる
    const timedOut = () => new ApiError(NETWORK_ERROR, null);
    const NOT_SENT = /^通信に失敗しました。もう一度お試しください$/;
    const sent = project({
      timeline: [
        ...started.timeline,
        { kind: 'user', text: '赤くして' },
        { kind: 'assistant', text: '赤くしました' },
      ],
    });
    // サーバーは Claude を呼ぶ前に、受け付けた発言を会話に入れて途中保存する
    const processing = project({
      ...started,
      timeline: [...started.timeline, { kind: 'user', text: '赤くして' }],
      pendingQuestion: null,
      needsRetry: true,
      waiting: true,
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    async function submit(text = '赤くして') {
      const input = await screen.findByLabelText('メッセージ');
      await userEvent.type(input, text);
      await userEvent.click(screen.getByRole('button', { name: '送信' }));
      return input;
    }

    /** 1 回目の取り直しの後、2 秒待って 2 回目の取り直しまで進める */
    async function recheck() {
      await waitFor(() => expect(fetchProject).toHaveBeenCalledTimes(2));
      await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    }

    it('取り直して返答が保存済みなら、送り直さずに最新の会話を出し、エラーは出さずに欄を空にする', async () => {
      vi.mocked(fetchProject).mockResolvedValueOnce(started).mockResolvedValueOnce(sent);
      vi.mocked(sendMessage).mockRejectedValue(timedOut());
      render(<ChatScreen projectId="p1" />);
      const input = await submit();
      expect(await screen.findByText('赤くしました')).toBeVisible();
      expect(fetchProject).toHaveBeenCalledTimes(2);
      expect(fetchProject).toHaveBeenLastCalledWith('p1', expect.any(AbortSignal));
      expect(sendMessage).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.queryByRole('status')).toBeNull();
      expect(input).toHaveValue('');
      await userEvent.type(input, '次');
      expect(screen.getByRole('button', { name: '送信' })).toBeEnabled();
    });

    it('取り直して自分の発言を処理中なら「考えています…」に戻して待ち、終われば返答を出す（エラーは一度も出さない）', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      vi.mocked(fetchProject)
        .mockResolvedValueOnce(started)
        .mockResolvedValueOnce(processing)
        .mockResolvedValueOnce(sent);
      vi.mocked(sendMessage).mockRejectedValue(timedOut());
      render(<ChatScreen projectId="p1" />);
      const input = await submit();
      await waitFor(() => expect(fetchProject).toHaveBeenCalledTimes(2));
      expect(await screen.findByRole('status')).toHaveTextContent(/^考えています…$/);
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.getByRole('button', { name: '送信' })).toBeDisabled();
      expect(input).toHaveValue('');
      await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
      expect(await screen.findByText('赤くしました')).toBeVisible();
      expect(screen.queryByRole('status')).toBeNull();
      expect(screen.queryByRole('alert')).toBeNull();
      expect(sendMessage).toHaveBeenCalledTimes(1);
    });

    it('応答が切れて取り直し待ちに移っても、待ち始めから数えて 10 秒で目安を出す（chat-wait-note.md の R1）', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      vi.mocked(fetchProject).mockResolvedValueOnce(started).mockResolvedValue(processing);
      let cut = (_: unknown) => {};
      vi.mocked(sendMessage).mockReturnValue(
        new Promise((_, reject) => {
          cut = reject;
        }),
      );
      render(<ChatScreen projectId="p1" />);
      await submit();
      await act(() => vi.advanceTimersByTimeAsync(6_000));
      await act(async () => cut(timedOut()));
      await waitFor(() => expect(fetchProject).toHaveBeenCalledTimes(2));
      expect(screen.getByRole('status')).toHaveTextContent(/^考えています…$/);
      await act(() => vi.advanceTimersByTimeAsync(4_000));
      expect(screen.getByRole('status')).toHaveTextContent('長いときは 2 分ほどかかります');
    });

    it('取り直してサーバーの処理が失敗していたら、保存された「再送」を出し、時間切れのエラーは出さない', async () => {
      const failed = project({
        timeline: [
          ...started.timeline,
          { kind: 'user', text: '赤くして' },
          { kind: 'error', text: 'Claude の応答がありませんでした' },
        ],
        needsRetry: true,
      });
      vi.mocked(fetchProject).mockResolvedValueOnce(started).mockResolvedValueOnce(failed);
      vi.mocked(sendMessage).mockRejectedValue(timedOut());
      render(<ChatScreen projectId="p1" />);
      await submit();
      expect(await screen.findByRole('button', { name: '再送' })).toBeEnabled();
      expect(screen.getByText('Claude の応答がありませんでした')).toBeVisible();
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('2 回取り直しても届いていなければ、2 秒後に通信失敗の文言を出して欄の文を残す（それまでは待ち状態）', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      vi.mocked(fetchProject).mockResolvedValue(started);
      vi.mocked(sendMessage).mockRejectedValue(timedOut());
      render(<ChatScreen projectId="p1" />);
      const input = await submit();
      await waitFor(() => expect(fetchProject).toHaveBeenCalledTimes(2));
      expect(screen.getByRole('status')).toHaveTextContent(/^考えています…$/);
      expect(screen.queryByRole('alert')).toBeNull();
      await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS / 2);
      expect(fetchProject).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole('alert')).toBeNull();
      await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS / 2);
      expect(await screen.findByRole('alert')).toHaveTextContent(NOT_SENT);
      expect(fetchProject).toHaveBeenCalledTimes(3);
      expect(screen.queryByRole('status')).toBeNull();
      expect(screen.getByRole('button', { name: '送信' })).toBeEnabled();
      expect(input).toHaveValue('赤くして');
      expect(sendMessage).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 3);
      expect(fetchProject).toHaveBeenCalledTimes(3);
    });

    it('1 回目では届いていなくても、2 秒後の取り直しで受け付けていればエラーは出さずに待つ', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      vi.mocked(fetchProject)
        .mockResolvedValueOnce(started)
        .mockResolvedValueOnce(started)
        .mockResolvedValueOnce(processing)
        .mockResolvedValue(sent);
      vi.mocked(sendMessage).mockRejectedValue(timedOut());
      render(<ChatScreen projectId="p1" />);
      const input = await submit();
      await recheck();
      await waitFor(() => expect(fetchProject).toHaveBeenCalledTimes(3));
      expect(await screen.findByRole('status')).toHaveTextContent(/^考えています…$/);
      expect(screen.queryByRole('alert')).toBeNull();
      expect(input).toHaveValue('');
      await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
      expect(await screen.findByText('赤くしました')).toBeVisible();
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('2 回目の取り直しに失敗したら、通信失敗の文言を出して欄の文を残す', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const cause = new Error('refetch failed');
      vi.mocked(fetchProject)
        .mockResolvedValueOnce(started)
        .mockResolvedValueOnce(started)
        .mockRejectedValueOnce(cause);
      vi.mocked(sendMessage).mockRejectedValue(timedOut());
      render(<ChatScreen projectId="p1" />);
      const input = await submit();
      await recheck();
      expect(await screen.findByRole('alert')).toHaveTextContent(NOT_SENT);
      expect(console.error).toHaveBeenCalledWith(cause);
      expect(input).toHaveValue('赤くして');
      expect(screen.getByRole('button', { name: '送信' })).toBeEnabled();
    });

    it('取り直しにも失敗したら、すぐに通信失敗の文言を出して待ち状態を抜け、欄の文を残す（取り直しは繰り返さない）', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const cause = new Error('refetch failed');
      vi.mocked(fetchProject).mockResolvedValueOnce(started).mockRejectedValueOnce(cause);
      vi.mocked(sendMessage).mockRejectedValue(timedOut());
      render(<ChatScreen projectId="p1" />);
      const input = await submit();
      expect(await screen.findByRole('alert')).toHaveTextContent(NOT_SENT);
      expect(screen.queryByRole('status')).toBeNull();
      expect(screen.getByRole('button', { name: '送信' })).toBeEnabled();
      expect(input).toHaveValue('赤くして');
      expect(console.error).toHaveBeenCalledWith(cause);
      await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 3);
      expect(fetchProject).toHaveBeenCalledTimes(2);
      expect(sendMessage).toHaveBeenCalledTimes(1);
    });

    it('別のタブの会話で増えただけで自分の発言が無ければ、最新を出したうえで通信失敗の文言を出して欄の文を残す', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const other = project({
        timeline: [
          ...started.timeline,
          { kind: 'user', text: '緑にして' },
          { kind: 'assistant', text: '緑にしました' },
        ],
      });
      vi.mocked(fetchProject).mockResolvedValueOnce(started).mockResolvedValue(other);
      vi.mocked(sendMessage).mockRejectedValue(timedOut());
      render(<ChatScreen projectId="p1" />);
      const input = await submit('青くして');
      await recheck();
      expect(await screen.findByRole('alert')).toHaveTextContent(NOT_SENT);
      expect(screen.getByText('緑にしました')).toBeVisible();
      expect(input).toHaveValue('青くして');
    });

    it('別のタブの依頼を処理中で自分の発言が無ければ、「考えています…」とともに通信失敗の文言を出して欄の文を残す', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const others = project({
        ...processing,
        timeline: [...started.timeline, { kind: 'user', text: '緑にして' }],
      });
      vi.mocked(fetchProject).mockResolvedValueOnce(started).mockResolvedValue(others);
      vi.mocked(sendMessage).mockRejectedValue(timedOut());
      render(<ChatScreen projectId="p1" />);
      const input = await submit('青くして');
      await recheck();
      expect(await screen.findByRole('alert')).toHaveTextContent(NOT_SENT);
      expect(screen.getByRole('status')).toHaveTextContent(/^考えています…$/);
      expect(screen.getByRole('button', { name: '送信' })).toBeDisabled();
      expect(input).toHaveValue('青くして');
    });

    it('同じ文の発言が送信前からあっても、送信の後に増えた中に無ければ受け付けていない扱いにする', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const before = project({
        timeline: [{ kind: 'user', text: '青くして' }, ...started.timeline],
        pendingQuestion: question,
      });
      const other = project({
        timeline: [...before.timeline, { kind: 'assistant', text: '別のタブの返答' }],
      });
      vi.mocked(fetchProject).mockResolvedValueOnce(before).mockResolvedValue(other);
      vi.mocked(sendMessage).mockRejectedValue(timedOut());
      render(<ChatScreen projectId="p1" />);
      const input = await submit('青くして');
      await recheck();
      expect(await screen.findByRole('alert')).toHaveTextContent(NOT_SENT);
      expect(input).toHaveValue('青くして');
    });

    it('成功なのに本文が読めない失敗も取り直して最新を出し、エラーは出さない', async () => {
      vi.mocked(fetchProject).mockResolvedValueOnce(started).mockResolvedValueOnce(sent);
      vi.mocked(sendMessage).mockRejectedValue(new ApiError(NETWORK_ERROR, 200));
      render(<ChatScreen projectId="p1" />);
      const input = await submit();
      expect(await screen.findByText('赤くしました')).toBeVisible();
      expect(fetchProject).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole('alert')).toBeNull();
      expect(input).toHaveValue('');
    });

    it('質問への回答は、その質問が回答待ちでなくなっていれば受け付けたとみなす', async () => {
      const answered = project({
        timeline: [
          { kind: 'assistant', text: 'こんにちは' },
          { kind: 'question', question, answer: '夜' },
          { kind: 'assistant', text: '夜にしました' },
        ],
      });
      vi.mocked(fetchProject).mockResolvedValueOnce(started).mockResolvedValueOnce(answered);
      vi.mocked(sendMessage).mockRejectedValue(timedOut());
      render(<ChatScreen projectId="p1" />);
      await userEvent.click(await screen.findByRole('button', { name: '質問カード:時間帯は？' }));
      expect(await screen.findByText('夜にしました')).toBeVisible();
      expect(screen.queryByRole('alert')).toBeNull();
      expect(sendMessage).toHaveBeenCalledTimes(1);
      expect(fetchProject).toHaveBeenCalledTimes(2);
    });

    it('再送は、会話が増えていなくても更新日時が変わっていれば受け付けたとみなす（書き出しだけで終わった回）', async () => {
      const retry = project({
        timeline: [{ kind: 'error', text: 'Claude の応答がありませんでした' }],
        needsRetry: true,
      });
      const published = project({
        ...retry,
        needsRetry: false,
        publishedVersion: 1,
        updatedAt: '2026-12-04T00:05:00.000Z',
      });
      vi.mocked(fetchProject).mockResolvedValueOnce(retry).mockResolvedValueOnce(published);
      vi.mocked(sendMessage).mockRejectedValue(timedOut());
      render(<ChatScreen projectId="p1" />);
      await userEvent.click(await screen.findByRole('button', { name: '再送' }));
      await waitFor(() => expect(screen.queryByRole('button', { name: '再送' })).toBeNull());
      expect(screen.queryByRole('alert')).toBeNull();
      expect(sendMessage).toHaveBeenCalledWith('p1', { kind: 'retry' });
      expect(sendMessage).toHaveBeenCalledTimes(1);
      expect(fetchProject).toHaveBeenCalledTimes(2);
    });

    it.each([
      ['質問への回答', '質問カード:時間帯は？'],
      ['再送', '再送'],
    ])('%sが届いていなければ、2 秒後に通信失敗の文言を出してボタンを戻す', async (_, name) => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      vi.mocked(fetchProject).mockResolvedValue(project({ ...started, needsRetry: true }));
      vi.mocked(sendMessage).mockRejectedValue(timedOut());
      render(<ChatScreen projectId="p1" />);
      await userEvent.click(await screen.findByRole('button', { name }));
      await recheck();
      expect(await screen.findByRole('alert')).toHaveTextContent(NOT_SENT);
      expect(screen.getByRole('button', { name })).toBeEnabled();
      expect(fetchProject).toHaveBeenCalledTimes(3);
      expect(sendMessage).toHaveBeenCalledTimes(1);
    });

    describe('「画像を添付」', () => {
      const image = { file: 'image-1.png', width: 4096, height: 2048, bytes: 1000 };
      const file = () => new File(['png'], 'sky.png', { type: 'image/png' });

      it('画像の数が増えていれば受け付けたとみなし、最新を出す（送り直さない）', async () => {
        const uploaded = project({
          timeline: [...started.timeline, { kind: 'notice', text: '画像をアップロードしました' }],
          uploads: [image],
        });
        vi.mocked(fetchProject).mockResolvedValueOnce(started).mockResolvedValueOnce(uploaded);
        vi.mocked(uploadImage).mockRejectedValue(timedOut());
        render(<ChatScreen projectId="p1" />);
        await screen.findByLabelText('メッセージ');
        await userEvent.upload(screen.getByLabelText('添付する画像'), file());
        expect(await screen.findByText('画像をアップロードしました')).toBeVisible();
        expect(uploadImage).toHaveBeenCalledTimes(1);
        expect(fetchProject).toHaveBeenCalledTimes(2);
        expect(screen.queryByRole('alert')).toBeNull();
      });

      it('会話が増えていても画像の数が増えていなければ（画面が古いだけ）、2 秒後に通信失敗の文言を出す', async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        const moved = project({
          timeline: [
            ...started.timeline,
            { kind: 'user', text: '緑にして' },
            { kind: 'assistant', text: '緑にしました' },
          ],
        });
        vi.mocked(fetchProject).mockResolvedValueOnce(started).mockResolvedValue(moved);
        vi.mocked(uploadImage).mockRejectedValue(timedOut());
        render(<ChatScreen projectId="p1" />);
        await screen.findByLabelText('メッセージ');
        await userEvent.upload(screen.getByLabelText('添付する画像'), file());
        await recheck();
        expect(await screen.findByRole('alert')).toHaveTextContent(NOT_SENT);
        expect(screen.getByRole('button', { name: '画像を添付' })).toBeEnabled();
        expect(uploadImage).toHaveBeenCalledTimes(1);
      });
    });

    describe('開いた直後の最初の送信', () => {
      it('時間切れでも取り直して、保存された最初の返答を出す', async () => {
        vi.mocked(fetchProject).mockResolvedValueOnce(project()).mockResolvedValueOnce(started);
        vi.mocked(sendMessage).mockRejectedValue(timedOut());
        render(<ChatScreen projectId="p1" />);
        expect(await screen.findByText('こんにちは')).toBeVisible();
        expect(sendMessage).toHaveBeenCalledTimes(1);
        expect(sendMessage).toHaveBeenCalledWith('p1', { kind: 'start' });
        expect(fetchProject).toHaveBeenCalledTimes(2);
        expect(screen.queryByRole('alert')).toBeNull();
      });

      it('取り直しても会話が始まっていなければ（届いていない）、2 秒後に送り直さずに通信失敗の文言を出す', async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        vi.mocked(fetchProject).mockResolvedValue(project());
        vi.mocked(sendMessage).mockRejectedValue(timedOut());
        render(<ChatScreen projectId="p1" />);
        await recheck();
        expect(await screen.findByRole('alert')).toHaveTextContent(NOT_SENT);
        expect(fetchProject).toHaveBeenCalledTimes(3);
        expect(sendMessage).toHaveBeenCalledTimes(1);
        expect(screen.queryByRole('status')).toBeNull();
      });

      it('取り直すと処理中なら、エラーは出さずに「考えています…」で待つ', async () => {
        vi.mocked(fetchProject)
          .mockResolvedValueOnce(project())
          .mockResolvedValueOnce(project({ waiting: true }));
        vi.mocked(sendMessage).mockRejectedValue(timedOut());
        render(<ChatScreen projectId="p1" />);
        await waitFor(() => expect(fetchProject).toHaveBeenCalledTimes(2));
        expect(await screen.findByRole('status')).toHaveTextContent(/^考えています…$/);
        expect(screen.queryByRole('alert')).toBeNull();
      });
    });

    it('返答を待つ間に画面を離れたら、時間切れになっても取り直さない', async () => {
      const reply = deferred<ProjectView>();
      vi.mocked(fetchProject).mockResolvedValue(started);
      vi.mocked(sendMessage).mockReturnValue(reply.promise);
      const { unmount } = render(<ChatScreen projectId="p1" />);
      await submit();
      expect(sendMessage).toHaveBeenCalledTimes(1);
      unmount();
      const rejected = Promise.reject(timedOut());
      rejected.catch(() => {});
      reply.resolve(rejected as unknown as ProjectView);
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(fetchProject).toHaveBeenCalledTimes(1);
    });

    it('2 秒待つ間に画面を離れたら、2 回目の取り直しはしない', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      vi.mocked(fetchProject).mockResolvedValue(started);
      vi.mocked(sendMessage).mockRejectedValue(timedOut());
      const { unmount } = render(<ChatScreen projectId="p1" />);
      await submit();
      await waitFor(() => expect(fetchProject).toHaveBeenCalledTimes(2));
      unmount();
      await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 3);
      expect(fetchProject).toHaveBeenCalledTimes(2);
    });

    it('409 で取り直して処理中でも、欄の文は残す（自分の発言が届いたとは限らない）', async () => {
      vi.mocked(fetchProject)
        .mockResolvedValueOnce(started)
        .mockResolvedValueOnce(project({ ...started, waiting: true }));
      vi.mocked(sendMessage).mockRejectedValue(new ApiError('前の返答を待っています', 409));
      render(<ChatScreen projectId="p1" />);
      const input = await submit();
      expect(await screen.findByRole('status')).toHaveTextContent(/^考えています…$/);
      expect(input).toHaveValue('赤くして');
    });
  });

  it('Error 以外の失敗は通信失敗の文言にする', async () => {
    vi.mocked(fetchProject).mockResolvedValue(started);
    vi.mocked(sendMessage).mockRejectedValue('boom');
    render(<ChatScreen projectId="p1" />);
    await userEvent.click(await screen.findByRole('button', { name: '質問カード:時間帯は？' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '通信に失敗しました。もう一度お試しください',
    );
    expect(fetchProject).toHaveBeenCalledTimes(1);
  });

  it('会話が空でも質問が出ていれば始め直さない', async () => {
    vi.mocked(fetchProject).mockResolvedValue(project({ pendingQuestion: question }));
    render(<ChatScreen projectId="p1" />);
    expect(await screen.findByLabelText('メッセージ')).toBeInTheDocument();
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('次の送信を始めたら、前のエラーを消す', async () => {
    vi.mocked(fetchProject).mockResolvedValue(started);
    vi.mocked(sendMessage)
      .mockRejectedValueOnce(new Error('前の失敗'))
      .mockReturnValueOnce(new Promise(() => {}));
    render(<ChatScreen projectId="p1" />);
    const input = await screen.findByLabelText('メッセージ');
    await userEvent.type(input, 'a');
    await userEvent.click(screen.getByRole('button', { name: '送信' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('前の失敗');
    await userEvent.click(screen.getByRole('button', { name: '質問カード:時間帯は？' }));
    expect(await screen.findByRole('status')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('Claude の返答が失敗していれば再送できる', async () => {
    vi.mocked(fetchProject).mockResolvedValue(
      project({ needsRetry: true, timeline: [{ kind: 'error', text: '受け取れませんでした' }] }),
    );
    vi.mocked(sendMessage).mockResolvedValue(started);
    render(<ChatScreen projectId="p1" />);
    await userEvent.click(await screen.findByRole('button', { name: '再送' }));
    expect(sendMessage).toHaveBeenCalledWith('p1', { kind: 'retry' });
    await waitFor(() => expect(screen.queryByRole('button', { name: '再送' })).toBeNull());
  });

  it('チャット欄から画像を送る', async () => {
    vi.mocked(fetchProject).mockResolvedValue(started);
    vi.mocked(uploadImage).mockResolvedValue(
      project({
        uploads: [{ file: 'image-1.png', width: 300, height: 200, bytes: 3 }],
        timeline: [{ kind: 'notice', text: 'アップロードしました' }],
      }),
    );
    render(<ChatScreen projectId="p1" />);
    const input = await screen.findByLabelText('添付する画像');
    const click = vi.spyOn(input, 'click');
    await userEvent.click(screen.getByRole('button', { name: '画像を添付' }));
    expect(click).toHaveBeenCalled();
    const file = new File(['png'], 'pano.png', { type: 'image/png' });
    await userEvent.upload(input, file);
    expect(uploadImage).toHaveBeenCalledWith('p1', file, null, 'background');
    expect(await screen.findByText('アップロードしました')).toBeInTheDocument();
    expect(input).toHaveValue('');
  });

  it('種類が分からないファイル（type が空）は送り、サーバーの判定に任せる', async () => {
    vi.mocked(fetchProject).mockResolvedValue(started);
    vi.mocked(uploadImage).mockResolvedValue(started);
    render(<ChatScreen projectId="p1" />);
    const input = await screen.findByLabelText('添付する画像');
    const unknown = new File(['a'], 'pano', { type: '' });
    await userEvent.upload(input, unknown, { applyAccept: false });
    await waitFor(() =>
      expect(uploadImage).toHaveBeenCalledWith('p1', unknown, null, 'background'),
    );
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('JPEG / PNG でないか 100 MB を超える画像は送らずに文言を出す', async () => {
    vi.mocked(fetchProject).mockResolvedValue(started);
    render(<ChatScreen projectId="p1" />);
    const input = await screen.findByLabelText('添付する画像');
    expect(input).toHaveAttribute('accept', 'image/jpeg,image/png,image/webp,image/avif');
    await userEvent.upload(input, new File(['a'], 'a.gif', { type: 'image/gif' }), {
      applyAccept: false,
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(NOT_IMAGE);

    const big = new File(['a'], 'big.png', { type: 'image/png' });
    Object.defineProperty(big, 'size', { value: MAX_IMAGE_BYTES + 1 });
    await userEvent.upload(input, big);
    const exact = new File(['a'], 'ok.png', { type: 'image/png' });
    Object.defineProperty(exact, 'size', { value: MAX_IMAGE_BYTES });
    vi.mocked(uploadImage).mockResolvedValue(started);
    expect(uploadImage).not.toHaveBeenCalled();
    await userEvent.upload(input, exact);
    expect(uploadImage).toHaveBeenCalledWith('p1', exact, null, 'background');
  });

  describe('画像のカード', () => {
    const card: Question = {
      id: 'toolu_card',
      text: 'LP に載せるロゴを選んでください',
      options: [{ label: '画像を使わない', value: 'skip' }],
      multiple: false,
      allowText: false,
      image: true,
    };
    const asked = project({
      pendingQuestion: card,
      timeline: [{ kind: 'question', question: card, answer: null }],
    });

    it('画像のカードは選択肢の質問ではなく画像のカードで出し、選んだ画像を質問の ID と送る', async () => {
      vi.mocked(fetchProject).mockResolvedValue(asked);
      vi.mocked(uploadImage).mockResolvedValue(started);
      render(<ChatScreen projectId="p1" />);
      expect(await screen.findByRole('region', { name: '画像の依頼' })).toHaveTextContent(
        'LP に載せるロゴを選んでください',
      );
      expect(screen.queryByRole('button', { name: /質問カード/ })).toBeNull();
      const file = new File(['png'], 'logo.png', { type: 'image/png' });
      await userEvent.upload(screen.getByLabelText('依頼された画像'), file);
      expect(uploadImage).toHaveBeenCalledWith('p1', file, 'toolu_card', 'lp');
      await waitFor(() => expect(screen.queryByRole('region', { name: '画像の依頼' })).toBeNull());
    });

    it('カードからの画像の送信が通信断でも、取り直して最新を出し、送り直さない', async () => {
      vi.mocked(fetchProject).mockResolvedValueOnce(asked).mockResolvedValueOnce(started);
      vi.mocked(uploadImage).mockRejectedValue(new ApiError(NETWORK_ERROR, null));
      render(<ChatScreen projectId="p1" />);
      const file = new File(['png'], 'logo.png', { type: 'image/png' });
      await userEvent.upload(await screen.findByLabelText('依頼された画像'), file);
      await waitFor(() => expect(screen.queryByRole('region', { name: '画像の依頼' })).toBeNull());
      expect(screen.getByText('こんにちは')).toBeVisible();
      expect(uploadImage).toHaveBeenCalledTimes(1);
      expect(uploadImage).toHaveBeenCalledWith('p1', file, 'toolu_card', 'lp');
      expect(fetchProject).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('「画像を使わない」が時間切れでも、取り直して最新を出し、送り直さない', async () => {
      vi.mocked(fetchProject).mockResolvedValueOnce(asked).mockResolvedValueOnce(started);
      vi.mocked(sendMessage).mockRejectedValue(new ApiError(NETWORK_ERROR, null));
      render(<ChatScreen projectId="p1" />);
      await userEvent.click(await screen.findByRole('button', { name: '画像を使わない' }));
      expect(await screen.findByText('こんにちは')).toBeVisible();
      expect(sendMessage).toHaveBeenCalledTimes(1);
      expect(fetchProject).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('「画像を使わない」は選択肢の回答として送る', async () => {
      vi.mocked(fetchProject).mockResolvedValue(asked);
      vi.mocked(sendMessage).mockResolvedValue(started);
      render(<ChatScreen projectId="p1" />);
      await userEvent.click(await screen.findByRole('button', { name: '画像を使わない' }));
      expect(sendMessage).toHaveBeenCalledWith('p1', {
        kind: 'answer',
        questionId: 'toolu_card',
        choices: ['skip'],
        text: '',
      });
    });

    it('LP の画像に使えない種類・100 MB を超える画像は送らずに文言を出す（カードは残す）', async () => {
      vi.mocked(fetchProject).mockResolvedValue(asked);
      vi.mocked(uploadImage).mockResolvedValue(asked);
      render(<ChatScreen projectId="p1" />);
      const input = await screen.findByLabelText('依頼された画像');
      await userEvent.upload(input, new File(['a'], 'a.gif', { type: 'image/gif' }), {
        applyAccept: false,
      });
      expect(await screen.findByRole('alert')).toHaveTextContent(NOT_IMAGE);
      const big = new File(['a'], 'big.png', { type: 'image/png' });
      Object.defineProperty(big, 'size', { value: MAX_IMAGE_BYTES + 1 });
      await userEvent.upload(input, big);
      expect(uploadImage).not.toHaveBeenCalled();
      expect(screen.getByRole('region', { name: '画像の依頼' })).toBeInTheDocument();
      const exact = new File(['a'], 'ok.png', { type: 'image/png' });
      Object.defineProperty(exact, 'size', { value: MAX_IMAGE_BYTES });
      await userEvent.upload(input, exact);
      expect(uploadImage).toHaveBeenCalledWith('p1', exact, 'toolu_card', 'lp');
      await waitFor(() => expect(screen.getByRole('button', { name: '画像を選ぶ' })).toBeEnabled());
      const jpeg = new File(['a'], 'ok.jpg', { type: 'image/jpeg' });
      await userEvent.upload(input, jpeg);
      await waitFor(() => expect(uploadImage).toHaveBeenCalledTimes(2));
      expect(vi.mocked(uploadImage).mock.calls[1]?.[1]).toBe(jpeg);
    });

    it('360 度背景のカードも、上限を超える画像を（縮めて送るので）断らない', async () => {
      const background: Question = {
        ...card,
        text: '360 度の写真を選んでください',
        purpose: 'background',
      };
      const backgroundAsked = project({
        pendingQuestion: background,
        timeline: [{ kind: 'question', question: background, answer: null }],
      });
      vi.mocked(fetchProject).mockResolvedValue(backgroundAsked);
      vi.mocked(uploadImage).mockResolvedValue(backgroundAsked);
      render(<ChatScreen projectId="p1" />);
      const input = await screen.findByLabelText('依頼された画像');
      const big = new File(['a'], 'big.jpg', { type: 'image/jpeg' });
      Object.defineProperty(big, 'size', { value: MAX_IMAGE_BYTES + 1 });
      await userEvent.upload(input, big);
      expect(await screen.findByRole('alert')).toHaveTextContent(
        '画像は 100 MB 以下にしてください',
      );
      await userEvent.upload(input, new File(['a'], 'a.gif', { type: 'image/gif' }), {
        applyAccept: false,
      });
      expect(uploadImage).not.toHaveBeenCalled();
      expect(screen.getByRole('alert')).toHaveTextContent(NOT_IMAGE);
      expect(screen.getByRole('region', { name: '画像の依頼' })).toBeInTheDocument();
      const photo = new File(['a'], 'photo.jpg', { type: 'image/jpeg' });
      Object.defineProperty(photo, 'size', { value: MAX_IMAGE_BYTES });
      await userEvent.upload(input, photo);
      expect(uploadImage).toHaveBeenCalledWith('p1', photo, 'toolu_card', 'background');
    });

    it('動画のカードは動画の上限（MP4・50 MB）で確かめ、「動画を使わない」で答えられる', async () => {
      const video: Question = { ...card, text: '流す動画を選んでください', purpose: 'video' };
      const videoAsked = project({
        pendingQuestion: video,
        timeline: [{ kind: 'question', question: video, answer: null }],
      });
      vi.mocked(fetchProject).mockResolvedValue(videoAsked);
      vi.mocked(uploadImage).mockResolvedValue(videoAsked);
      render(<ChatScreen projectId="p1" />);
      const input = await screen.findByLabelText('依頼された動画');
      expect(screen.getByRole('button', { name: '動画を使わない' })).toBeEnabled();
      const big = new File(['a'], 'big.mp4', { type: 'video/mp4' });
      Object.defineProperty(big, 'size', { value: 50 * 1024 * 1024 + 1 });
      await userEvent.upload(input, big);
      expect(await screen.findByRole('alert')).toHaveTextContent(
        '動画は MP4 の 50 MB 以下にしてください',
      );
      expect(uploadImage).not.toHaveBeenCalled();
      const movie = new File(['a'], 'movie.mp4', { type: 'video/mp4' });
      Object.defineProperty(movie, 'size', { value: 11 * 1024 * 1024 });
      await userEvent.upload(input, movie);
      expect(uploadImage).toHaveBeenCalledWith('p1', movie, 'toolu_card', 'video');
    });

    it('返答待ちのあいだはカードを押せない', async () => {
      vi.mocked(fetchProject).mockResolvedValue({ ...asked, waiting: true });
      render(<ChatScreen projectId="p1" />);
      expect(await screen.findByRole('button', { name: '画像を選ぶ' })).toBeDisabled();
    });
  });

  it('ファイルを選ばずに閉じたら何もしない', async () => {
    vi.mocked(fetchProject).mockResolvedValue(started);
    render(<ChatScreen projectId="p1" />);
    const input = await screen.findByLabelText('添付する画像');
    input.dispatchEvent(new Event('change', { bubbles: true }));
    expect(uploadImage).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('無いプロジェクトは案内とトップへのリンク', async () => {
    vi.mocked(fetchProject).mockRejectedValue(new ApiError('プロジェクトが見つかりません', 404));
    render(<ChatScreen projectId="p1" />);
    expect(await screen.findByText('プロジェクトが見つかりません')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'トップへ戻る' })).toHaveAttribute('href', '/');
  });

  it('読み込みの失敗は文言を出す', async () => {
    vi.mocked(fetchProject).mockRejectedValue(
      new ApiError('通信に失敗しました。もう一度お試しください', 500),
    );
    render(<ChatScreen projectId="p1" />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '通信に失敗しました。もう一度お試しください',
    );
  });

  it('アンマウントで読み込みを中断し、中断の失敗は出さない', async () => {
    let signal: AbortSignal | undefined;
    vi.mocked(fetchProject).mockImplementation((_id, s) => {
      signal = s;
      return new Promise((_resolve, reject) =>
        s?.addEventListener('abort', () => reject(new Error('aborted'))),
      );
    });
    vi.mocked(fetchShare).mockImplementation(
      (_id, s) =>
        new Promise((_resolve, reject) =>
          s?.addEventListener('abort', () => reject(new Error('aborted'))),
        ),
    );
    const { unmount } = render(<ChatScreen projectId="p1" />);
    unmount();
    expect(signal?.aborted).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(console.error).not.toHaveBeenCalled();
  });

  it('共有情報の取得の失敗はログだけ残す', async () => {
    vi.mocked(fetchProject).mockResolvedValue(
      project({ publishedVersion: 1, timeline: [{ kind: 'user', text: 'a' }] }),
    );
    const cause = new Error('share failed');
    vi.mocked(fetchShare).mockRejectedValue(cause);
    render(<ChatScreen projectId="p1" />);
    await waitFor(() => expect(console.error).toHaveBeenCalledWith(cause));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', { name: 'スマホで開く' })).toBeNull();
  });

  it('LAN のサーバーが起動中なら、公開できるまで 2 秒ごとに共有情報を取り直す', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(fetchProject).mockResolvedValue(
      project({ publishedVersion: 1, timeline: [{ kind: 'user', text: 'a' }] }),
    );
    const cause = new Error('share failed');
    vi.mocked(fetchShare)
      .mockReset()
      .mockResolvedValueOnce({ status: 'starting' })
      .mockRejectedValueOnce(cause)
      .mockResolvedValueOnce({ status: 'starting' })
      .mockResolvedValueOnce(share);
    const { unmount } = render(<ChatScreen projectId="p1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'スマホで開く' }));
    expect(screen.getByText('生成ページを LAN に公開する準備をしています')).toBeVisible();
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS - 500);
    expect(fetchShare).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(500);
    await waitFor(() => expect(console.error).toHaveBeenCalledWith(cause));
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    await waitFor(() => expect(fetchShare).toHaveBeenCalledTimes(3));
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    expect(await screen.findByRole('img', { name: 'スマホで開く QR コード' })).toBeVisible();
    expect(screen.queryByText(/準備をしています/)).toBeNull();
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 3);
    expect(fetchShare).toHaveBeenCalledTimes(4);
    expect(fetchShare).toHaveBeenLastCalledWith('p1', expect.any(AbortSignal));
    unmount();
    vi.useRealTimers();
  });

  it('起動中のまま画面を離れたら取り直しを止める', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(fetchProject).mockResolvedValue(started);
    vi.mocked(fetchShare)
      .mockReset()
      .mockResolvedValueOnce({ status: 'starting' })
      .mockImplementation(
        (_id, s) =>
          new Promise((_resolve, reject) =>
            s?.addEventListener('abort', () => reject(new Error('aborted'))),
          ),
      );
    const { unmount } = render(<ChatScreen projectId="p1" />);
    await screen.findByRole('button', { name: '質問カード:時間帯は？' });
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    await waitFor(() => expect(fetchShare).toHaveBeenCalledTimes(2));
    const signal = vi.mocked(fetchShare).mock.calls[1]?.[1];
    unmount();
    expect(signal?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 3);
    expect(fetchShare).toHaveBeenCalledTimes(2);
    expect(console.error).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('読み込めないプロジェクトは案内とトップへのリンク', async () => {
    vi.mocked(fetchProject).mockRejectedValue(
      new ApiError('このプロジェクトは読み込めません', 422),
    );
    render(<ChatScreen projectId="p1" />);
    expect(await screen.findByText('このプロジェクトは読み込めません')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'トップへ戻る' })).toHaveAttribute('href', '/');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('返答待ちのプロジェクトを開き直したら、待ち状態を出して終わるまで取り直す', async () => {
    expect(POLL_INTERVAL_MS).toBe(2000);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(fetchProject)
      .mockResolvedValueOnce(project({ waiting: true }))
      .mockResolvedValueOnce(project({ waiting: true }))
      .mockResolvedValueOnce(started);
    render(<ChatScreen projectId="p1" />);
    expect(await screen.findByRole('status')).toHaveTextContent(/^考えています…$/);
    expect(screen.getByRole('button', { name: '画像を添付' })).toBeDisabled();
    expect(sendMessage).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS - 500);
    expect(fetchProject).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(500);
    await waitFor(() => expect(fetchProject).toHaveBeenCalledTimes(2));
    expect(screen.getByRole('status')).toBeInTheDocument();
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    expect(await screen.findByRole('button', { name: '質問カード:時間帯は？' })).toBeEnabled();
    expect(screen.queryByRole('status')).toBeNull();
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    expect(fetchProject).toHaveBeenCalledTimes(3);
    expect(sendMessage).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('返答待ちでないプロジェクトは取り直さない', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(fetchProject).mockResolvedValue(started);
    render(<ChatScreen projectId="p1" />);
    await screen.findByRole('button', { name: '質問カード:時間帯は？' });
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 3);
    expect(fetchProject).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('取り直しの失敗はログに残して、また取り直す。離れたら止める', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const cause = new Error('poll failed');
    vi.mocked(fetchProject)
      .mockResolvedValueOnce(project({ waiting: true }))
      .mockRejectedValueOnce(cause)
      .mockResolvedValue(project({ waiting: true }));
    const { unmount } = render(<ChatScreen projectId="p1" />);
    await screen.findByRole('status');
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    await waitFor(() => expect(console.error).toHaveBeenCalledWith(cause));
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    await waitFor(() => expect(fetchProject).toHaveBeenCalledTimes(3));
    expect(fetchProject).toHaveBeenLastCalledWith('p1', expect.any(AbortSignal));
    const signal = vi.mocked(fetchProject).mock.calls[2]?.[1];
    unmount();
    expect(signal?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 3);
    expect(fetchProject).toHaveBeenCalledTimes(3);
    expect(screen.queryByRole('alert')).toBeNull();
    vi.useRealTimers();
  });

  it('別の経路で作ったプロジェクトは理由を出し、送信・添付・再送・回答をさせない', async () => {
    const reason =
      'このプロジェクトは Claude Code で作ったため、いまの設定（API）では続けられません';
    vi.mocked(fetchProject).mockResolvedValue({
      ...started,
      needsRetry: true,
      blockedReason: reason,
    });
    render(<ChatScreen projectId="p1" />);
    expect(await screen.findByText(reason)).toHaveClass('blocked');
    expect(screen.getByRole('button', { name: '画像を添付' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '再送' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '質問カード:時間帯は？' })).toBeDisabled();
    await userEvent.type(screen.getByLabelText('メッセージ'), 'a');
    expect(screen.getByRole('button', { name: '送信' })).toBeDisabled();
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('作った直後でも、別の経路のプロジェクトなら会話を始めない', async () => {
    vi.mocked(fetchProject).mockResolvedValue(project({ blockedReason: '続けられません' }));
    render(<ChatScreen projectId="p1" />);
    expect(await screen.findByText('続けられません')).toBeInTheDocument();
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('続けられるプロジェクトには理由を出さない', async () => {
    vi.mocked(fetchProject).mockResolvedValue(started);
    const { container } = render(<ChatScreen projectId="p1" />);
    await screen.findByLabelText('メッセージ');
    expect(container.querySelector('.blocked')).toBeNull();
  });

  it('送信を続けて 2 回押しても、送るのは 1 回で、返答が来るまで待ち状態のまま', async () => {
    vi.mocked(fetchProject).mockResolvedValue(started);
    const reply = deferred<ProjectView>();
    vi.mocked(sendMessage).mockReturnValue(reply.promise);
    render(<ChatScreen projectId="p1" />);
    const input = await screen.findByLabelText('メッセージ');
    fireEvent.change(input, { target: { value: 'a' } });
    const form = input.closest('form') as HTMLFormElement;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('status')).toBeInTheDocument();
    reply.resolve(started);
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
    fireEvent.change(input, { target: { value: 'b' } });
    fireEvent.submit(form);
    expect(sendMessage).toHaveBeenCalledTimes(2);
  });

  it('読み込みの ApiError 以外の失敗も文言を出す', async () => {
    vi.mocked(fetchProject).mockRejectedValue(new Error('ネットワークが切れました'));
    render(<ChatScreen projectId="p1" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('ネットワークが切れました');
  });

  it('取り直しの途中で離れたら、中断の失敗は出さない', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(fetchProject)
      .mockResolvedValueOnce(project({ waiting: true }))
      .mockImplementation(
        (_id, s) =>
          new Promise((_resolve, reject) =>
            s?.addEventListener('abort', () => reject(new Error('aborted'))),
          ),
      );
    const { unmount } = render(<ChatScreen projectId="p1" />);
    await screen.findByRole('status');
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    await waitFor(() => expect(fetchProject).toHaveBeenCalledTimes(2));
    unmount();
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    expect(console.error).not.toHaveBeenCalled();
    expect(fetchProject).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  describe('手で編集する', () => {
    const published = project({
      title: '夜の森',
      config: editConfig,
      publishedVersion: 2,
      uploads: editUploads,
      timeline: [{ kind: 'assistant', text: 'できました' }],
    });
    const confirmed = project({
      ...published,
      config: { ...editConfig, lp: { ...editConfig.lp, align: 'left' } },
      publishedVersion: 3,
      timeline: [
        { kind: 'assistant', text: 'できました' },
        { kind: 'user', text: 'LP を手で編集しました' },
        { kind: 'assistant', text: '受け取りました' },
      ],
    });

    async function openLp(initial = published) {
      stubMatchMedia(true);
      vi.mocked(fetchProject).mockResolvedValue(initial);
      render(<ChatScreen projectId="p1" />);
      await userEvent.click(await screen.findByRole('button', { name: 'LP を編集' }));
      await userEvent.selectOptions(screen.getByLabelText('揃え'), 'left');
    }

    it('印刷用のポスターの見出しに、AR のタイトルを入れる', async () => {
      vi.mocked(fetchProject).mockResolvedValue(published);
      render(<ChatScreen projectId="p1" />);
      await userEvent.click(await screen.findByRole('button', { name: '公開する' }));
      const summary = screen.getByText('印刷用の QR コードを作る');
      await userEvent.click(summary);
      await userEvent.type(
        within(summary.closest('details') as HTMLElement).getByRole('textbox', {
          name: '置いた先の URL',
        }),
        'https://example.com/{Enter}',
      );
      const { title } = editConfig;
      expect(await screen.findByRole('textbox', { name: '見出し（40 文字まで）' })).toHaveValue(
        title,
      );
    });

    it('鉛筆で開き、確定すると編集画面を隠して返答を待ち、終われば閉じて会話と版を出す', async () => {
      const reply = deferred<ProjectView>();
      vi.mocked(confirmEdit).mockReturnValue(reply.promise);
      await openLp();
      expect(screen.getByRole('dialog', { name: 'LP の編集' })).toBeInTheDocument();
      // 後ろのチャットとプレビューは操作できない（確定中に隠したら戻す）
      const page = document.querySelector('.page') as HTMLElement;
      expect(page).toContainElement(screen.getByLabelText('メッセージ'));
      expect(page).toHaveAttribute('inert');
      await userEvent.click(screen.getByRole('button', { name: '確定' }));
      expect(page).not.toHaveAttribute('inert');
      expect(confirmEdit).toHaveBeenCalledWith('p1', {
        target: 'lp',
        baseVersion: 2,
        config: confirmed.config,
      });
      expect(screen.getByRole('dialog', { hidden: true })).toHaveAttribute('hidden');
      expect(screen.getByRole('status')).toHaveTextContent(/^考えています…$/);
      expect(screen.getByRole('button', { name: 'LP を編集' })).toBeDisabled();
      reply.resolve(confirmed);
      expect(await screen.findByText('受け取りました')).toBeInTheDocument();
      expect(page).not.toHaveAttribute('inert');
      expect(screen.queryByRole('dialog', { hidden: true })).toBeNull();
      expect(screen.getByText('LP を手で編集しました')).toHaveClass('bubble', 'user');
      expect(screen.getByTitle('LP のプレビュー')).toHaveAttribute('src', '/ar/p1/?v=3');
      expect(screen.queryByRole('status')).toBeNull();
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('確定して返答が足されたら、自分の発言を飛ばして返答の先頭へ送る（動きを減らす設定では瞬時）', async () => {
      stubItemRects(scroll.box, 100);
      vi.mocked(confirmEdit).mockResolvedValue(confirmed);
      await openLp();
      // 編集画面の後ろ（inert）にある会話の欄
      const timeline = screen.getByRole('list', { name: '会話', hidden: true });
      await userEvent.click(screen.getByRole('button', { name: '確定' }));
      await screen.findByText('受け取りました');
      // 1 番目は自分の発言、2 番目が AI の返答。stubMatchMedia(true) はどの問い合わせにも一致する
      expect(scroll.scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 200, behavior: 'auto' });
      expect(scroll.scrollTo.mock.contexts[0]).toBe(timeline);
    });

    it('画像トラッキングのプロジェクトでも 3D の鉛筆を出し、部品の 3D の編集画面を開く（R15）', async () => {
      stubMatchMedia(true);
      vi.mocked(fetchProject).mockResolvedValue({ ...published, config: itConfig });
      render(<ChatScreen projectId="p1" />);
      expect(await screen.findByRole('button', { name: 'LP を編集' })).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: '3D を編集' }));
      expect(screen.getByRole('dialog', { name: '3D の編集' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '1. 動画' })).toBeInTheDocument();
    });

    it('3D の編集画面から足した動画はプロジェクトに入り、欄で選ばれる（R17）', async () => {
      stubMatchMedia(true);
      const video = { file: 'video-1.mp4', kind: 'video' as const, bytes: 10, seconds: 5 };
      const added = { file: 'video-2.mp4', kind: 'video' as const, bytes: 10, seconds: 3 };
      const it2 = { ...published, config: itConfig, media: [video] };
      vi.mocked(fetchProject).mockResolvedValue(it2);
      vi.mocked(addMedia).mockResolvedValue({
        project: { ...it2, media: [video, added] },
        media: added,
      });
      render(<ChatScreen projectId="p1" />);
      await userEvent.click(await screen.findByRole('button', { name: '3D を編集' }));
      await userEvent.click(screen.getByRole('button', { name: '1. 動画' }));
      await userEvent.upload(
        screen.getByLabelText('動画をアップロード'),
        new File(['x'], 'a.mp4', { type: 'video/mp4' }),
      );
      expect(addMedia).toHaveBeenCalledWith('p1', expect.any(File), 'video');
      await waitFor(() => expect(screen.getByLabelText('動画')).toHaveValue('video-2.mp4'));
    });

    it('3D の鉛筆で 3D の編集画面を開き、閉じるで閉じる', async () => {
      stubMatchMedia(true);
      vi.mocked(fetchProject).mockResolvedValue(published);
      render(<ChatScreen projectId="p1" />);
      await userEvent.click(await screen.findByRole('button', { name: '3D を編集' }));
      expect(screen.getByRole('dialog', { name: '3D の編集' })).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: '閉じる' }));
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('断られたら（409・400）編集中の内容のまま出し直して文言を出し、画面は最新に取り直す（開き直すと新しい設定から）', async () => {
      const stale = '編集中に設定が変わりました。開き直してください';
      vi.mocked(confirmEdit)
        .mockRejectedValueOnce(new ApiError(stale, 409))
        .mockRejectedValueOnce(new ApiError('設定に誤りがあります', 400));
      await openLp();
      const other = project({
        ...published,
        config: { ...editConfig, lp: { ...editConfig.lp, font: 'mincho' } },
        publishedVersion: 3,
      });
      vi.mocked(fetchProject).mockResolvedValue(other);
      await userEvent.click(screen.getByRole('button', { name: '確定' }));
      const dialog = await screen.findByRole('dialog', { name: 'LP の編集' });
      expect(within(dialog).getByRole('alert')).toHaveTextContent(stale);
      expect(screen.getByLabelText('揃え')).toHaveValue('left');
      expect(screen.getByLabelText('書体')).toHaveValue('gothic');
      expect(fetchProject).toHaveBeenCalledTimes(2);
      expect(screen.getByTitle('LP のプレビュー')).toHaveAttribute('src', '/ar/p1/?v=3');
      expect(screen.queryByRole('status')).toBeNull();
      await userEvent.click(screen.getByRole('button', { name: '確定' }));
      await waitFor(() =>
        expect(within(dialog).getByRole('alert')).toHaveTextContent('設定に誤りがあります'),
      );
      // 捨てて開き直すと、取り直した設定と版から始まる
      await userEvent.click(screen.getByRole('button', { name: '閉じる' }));
      await userEvent.click(screen.getByRole('button', { name: '捨てる' }));
      await userEvent.click(screen.getByRole('button', { name: 'LP を編集' }));
      expect(screen.getByLabelText('書体')).toHaveValue('mincho');
      expect(screen.getByLabelText('揃え')).toHaveValue('center');
      // 開き直した編集画面には、前の断られた文言を出さない
      expect(
        within(screen.getByRole('dialog', { name: 'LP の編集' })).queryByRole('alert'),
      ).toBeNull();
      await userEvent.selectOptions(screen.getByLabelText('揃え'), 'left');
      vi.mocked(confirmEdit).mockResolvedValueOnce(confirmed);
      await userEvent.click(screen.getByRole('button', { name: '確定' }));
      expect(vi.mocked(confirmEdit).mock.calls[2]?.[1].baseVersion).toBe(3);
    });

    it('断られた後も「元に戻す」で直す前まで戻れ、閉じて開き直すと戻せるものは無い', async () => {
      vi.mocked(confirmEdit).mockRejectedValueOnce(new ApiError('開き直してください', 409));
      await openLp();
      await userEvent.click(screen.getByRole('button', { name: '確定' }));
      await screen.findByRole('dialog', { name: 'LP の編集' });
      await userEvent.click(screen.getByRole('button', { name: '元に戻す' }));
      expect(screen.getByLabelText('揃え')).toHaveValue('center');
      expect(screen.getByRole('button', { name: '元に戻す' })).toBeDisabled();
      await userEvent.click(screen.getByRole('button', { name: 'やり直す' }));
      expect(screen.getByLabelText('揃え')).toHaveValue('left');
      await userEvent.click(screen.getByRole('button', { name: '閉じる' }));
      await userEvent.click(screen.getByRole('button', { name: '捨てる' }));
      await userEvent.click(screen.getByRole('button', { name: 'LP を編集' }));
      expect(screen.getByRole('button', { name: '元に戻す' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'やり直す' })).toBeDisabled();
    });

    it('編集画面を開く前は後ろを操作でき、確定を送るとチャットに出ていた文言を消す', async () => {
      const reply = deferred<ProjectView>();
      vi.mocked(confirmEdit).mockReturnValue(reply.promise);
      stubMatchMedia(true);
      vi.mocked(fetchProject).mockResolvedValue(published);
      render(<ChatScreen projectId="p1" />);
      const input = await screen.findByLabelText('添付する画像');
      const page = document.querySelector('.page') as HTMLElement;
      expect(page).not.toHaveAttribute('inert');
      await userEvent.upload(input, new File(['a'], 'a.gif', { type: 'image/gif' }), {
        applyAccept: false,
      });
      expect(await screen.findByRole('alert')).toHaveTextContent(NOT_IMAGE);
      await userEvent.click(screen.getByRole('button', { name: 'LP を編集' }));
      await userEvent.selectOptions(screen.getByLabelText('揃え'), 'left');
      await userEvent.click(screen.getByRole('button', { name: '確定' }));
      expect(screen.queryByRole('alert')).toBeNull();
      reply.resolve(confirmed);
      expect(await screen.findByText('受け取りました')).toBeInTheDocument();
    });

    it('確定の返答を待っている間は、チャットからの送信も送らない', async () => {
      const reply = deferred<ProjectView>();
      vi.mocked(confirmEdit).mockReturnValue(reply.promise);
      await openLp();
      await userEvent.click(screen.getByRole('button', { name: '確定' }));
      const input = screen.getByLabelText('メッセージ');
      fireEvent.change(input, { target: { value: 'a' } });
      fireEvent.submit(input.closest('form') as HTMLFormElement);
      expect(sendMessage).not.toHaveBeenCalled();
      reply.resolve(confirmed);
      expect(await screen.findByText('受け取りました')).toBeInTheDocument();
    });

    it('断られた後に確定を送り直すと、返答を待つ間に前の文言を残さない', async () => {
      const reply = deferred<ProjectView>();
      vi.mocked(confirmEdit)
        .mockRejectedValueOnce(new ApiError('設定に誤りがあります', 400))
        .mockReturnValueOnce(reply.promise);
      await openLp();
      await userEvent.click(screen.getByRole('button', { name: '確定' }));
      const dialog = await screen.findByRole('dialog', { name: 'LP の編集' });
      expect(within(dialog).getByRole('alert')).toHaveTextContent('設定に誤りがあります');
      await userEvent.click(screen.getByRole('button', { name: '確定' }));
      expect(dialog).toHaveAttribute('hidden');
      expect(dialog).not.toHaveTextContent('設定に誤りがあります');
      reply.resolve(confirmed);
      expect(await screen.findByText('受け取りました')).toBeInTheDocument();
    });

    it('通信が途切れて、別のタブの書き出しで版が上がっていた（自分の編集ではない）ときは編集画面に文言を出す', async () => {
      vi.mocked(confirmEdit).mockRejectedValueOnce(new Error('途切れ'));
      await openLp();
      // 版は 1 つ上がったが、設定は自分の編集と違う
      vi.mocked(fetchProject).mockResolvedValueOnce(
        project({ ...published, publishedVersion: 3, config: editConfig }),
      );
      await userEvent.click(screen.getByRole('button', { name: '確定' }));
      const dialog = await screen.findByRole('dialog', { name: 'LP の編集' });
      expect(within(dialog).getByRole('alert')).toHaveTextContent('途切れ');
      expect(screen.getByLabelText('揃え')).toHaveValue('left');
    });

    it('通信が途切れて、版が 2 つ以上上がっていたときも閉じない', async () => {
      vi.mocked(confirmEdit).mockRejectedValueOnce(new Error('途切れ'));
      await openLp();
      vi.mocked(fetchProject).mockResolvedValueOnce({ ...confirmed, publishedVersion: 4 });
      await userEvent.click(screen.getByRole('button', { name: '確定' }));
      const dialog = await screen.findByRole('dialog', { name: 'LP の編集' });
      expect(within(dialog).getByRole('alert')).toHaveTextContent('途切れ');
    });

    it('通信が途切れても保存されていれば閉じてチャットに文言を出す', async () => {
      vi.mocked(confirmEdit).mockRejectedValueOnce(new Error('通信が途切れました'));
      await openLp();
      vi.mocked(fetchProject).mockResolvedValueOnce(confirmed);
      await userEvent.click(screen.getByRole('button', { name: '確定' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('通信が途切れました');
      expect(screen.queryByRole('dialog', { hidden: true })).toBeNull();
      expect(screen.getByText('受け取りました')).toBeInTheDocument();
    });

    it('保存されていない（版が同じ）・確かめられないときは編集画面に文言を出す', async () => {
      vi.mocked(confirmEdit)
        .mockRejectedValueOnce(new Error('途切れ 1'))
        .mockRejectedValueOnce(new Error('途切れ 2'));
      await openLp();
      vi.mocked(fetchProject).mockResolvedValueOnce(published);
      await userEvent.click(screen.getByRole('button', { name: '確定' }));
      const dialog = await screen.findByRole('dialog', { name: 'LP の編集' });
      expect(within(dialog).getByRole('alert')).toHaveTextContent('途切れ 1');
      vi.mocked(fetchProject).mockRejectedValueOnce(new Error('取れない'));
      await userEvent.click(screen.getByRole('button', { name: '確定' }));
      await waitFor(() => expect(within(dialog).getByRole('alert')).toHaveTextContent('途切れ 2'));
      expect(confirmEdit).toHaveBeenCalledTimes(2);
    });

    it('他の送信の返答を待っている間は確定を送らない', async () => {
      const reply = deferred<ProjectView>();
      vi.mocked(sendMessage).mockReturnValue(reply.promise);
      await openLp();
      const input = screen.getByLabelText('メッセージ');
      fireEvent.change(input, { target: { value: 'a' } });
      fireEvent.submit(input.closest('form') as HTMLFormElement);
      await userEvent.click(screen.getByRole('button', { name: '確定' }));
      expect(confirmEdit).not.toHaveBeenCalled();
      expect(screen.getByRole('dialog', { name: 'LP の編集' })).not.toHaveAttribute('hidden');
      reply.resolve(published);
      await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
    });

    it('編集画面から足した画像はプロジェクトに入り、確定は開いたときの版で送る', async () => {
      const added = { file: 'image-3.png', width: 64, height: 64, bytes: 10 };
      vi.mocked(addImage).mockResolvedValue({
        project: { ...published, publishedVersion: 5, uploads: [...editUploads, added] },
        image: added,
      });
      vi.mocked(confirmEdit).mockResolvedValue(confirmed);
      await openLp();
      await userEvent.selectOptions(screen.getByLabelText('背景'), 'image');
      await userEvent.upload(
        screen.getByLabelText('背景の画像をアップロード'),
        new File(['x'], 'a.png', { type: 'image/png' }),
      );
      expect(addImage).toHaveBeenCalledWith('p1', expect.any(File), 'lp', undefined);
      await waitFor(() => expect(screen.getByLabelText('背景の画像')).toHaveValue('image-3.png'));
      await userEvent.click(screen.getByRole('button', { name: '確定' }));
      expect(vi.mocked(confirmEdit).mock.calls[0]?.[1]).toMatchObject({
        baseVersion: 2,
        config: { lp: { background: { type: 'image', file: 'image-3.png', dim: 0.3 } } },
      });
    });

    it('書き出す前・設定が無いときは鉛筆を出さず、続けられないプロジェクトでは押せない', async () => {
      stubMatchMedia(true);
      vi.mocked(fetchProject).mockResolvedValue(
        project({ ...published, config: null, timeline: [{ kind: 'assistant', text: 'x' }] }),
      );
      const { unmount } = render(<ChatScreen projectId="p1" />);
      await screen.findByText('x');
      expect(screen.queryByRole('button', { name: 'LP を編集' })).toBeNull();
      unmount();
      vi.mocked(fetchProject).mockResolvedValue({ ...published, blockedReason: '続けられません' });
      render(<ChatScreen projectId="p1" />);
      expect(await screen.findByRole('button', { name: 'LP を編集' })).toBeDisabled();
      expect(screen.getByRole('button', { name: '3D を編集' })).toBeDisabled();
    });
  });

  describe('次に頼めること', () => {
    const done = (overrides: Partial<ProjectView> = {}) =>
      project({
        config: editConfig,
        publishedVersion: 1,
        timeline: [{ kind: 'assistant', text: '完成です' }],
        ...overrides,
      });
    const region = () => screen.queryByRole('region', { name: '次に頼めること' });
    const composer = () => screen.getByLabelText<HTMLTextAreaElement>('メッセージ');
    const open = async (view: ProjectView) => {
      vi.mocked(fetchProject).mockResolvedValue(view);
      const rendered = render(<ChatScreen projectId="p1" />);
      await screen.findByText('完成です');
      return rendered;
    };

    it('書き出した設定でまだ使っていないものを出す', async () => {
      await open(done());
      const list = within(region() as HTMLElement).getByRole('list');
      expect(
        within(list)
          .getAllByRole('button')
          .map((b) => b.textContent || b.getAttribute('aria-label')),
      ).toEqual([
        'ロゴを入れる',
        '記念写真を撮れるようにする',
        '見つけるゲームにする',
        '押すと説明が出るようにする',
        'ほかの案',
      ]);
    });

    it('押すと文が入力欄に入って続きを打て、送信はしない。別の案を押すと置き換わる', async () => {
      await open(done());
      await userEvent.click(screen.getByRole('button', { name: 'ロゴを入れる' }));
      expect(composer()).toHaveValue('開始画面に、お店や会社のロゴを入れたいです。');
      expect(composer()).toHaveFocus();
      expect(composer().selectionStart).toBe(composer().value.length);
      await userEvent.click(screen.getByRole('button', { name: '見つけるゲームにする' }));
      expect(composer()).toHaveValue('置いた物を見つけて遊べるゲームにしてください。');
      await userEvent.keyboard('5 つで');
      expect(composer()).toHaveValue('置いた物を見つけて遊べるゲームにしてください。5 つで');
      expect(region()).toBeNull();
      expect(sendMessage).not.toHaveBeenCalled();
    });

    it('入れた文を送れて、付いた機能は次の案に替わる', async () => {
      await open(done());
      vi.mocked(sendMessage).mockResolvedValue(
        done({
          publishedVersion: 2,
          config: { ...editConfig, ui: { ...editConfig.ui, photo: 'bottom' } },
        }),
      );
      await userEvent.click(screen.getByRole('button', { name: '記念写真を撮れるようにする' }));
      await userEvent.click(screen.getByRole('button', { name: '送信' }));
      expect(sendMessage).toHaveBeenCalledExactlyOnceWith('p1', {
        kind: 'text',
        text: '体験中に記念写真を撮れるように、撮影ボタンを付けてください。',
      });
      expect(await screen.findByRole('button', { name: '写真に文字を入れる' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '記念写真を撮れるようにする' })).toBeNull();
      expect(composer()).toHaveValue('');
    });

    it('送って返答を待っている間は出さない', async () => {
      await open(done());
      const reply = deferred<ProjectView>();
      vi.mocked(sendMessage).mockReturnValue(reply.promise);
      await userEvent.click(screen.getByRole('button', { name: 'ロゴを入れる' }));
      await userEvent.click(screen.getByRole('button', { name: '送信' }));
      expect(screen.getByText('考えています…')).toBeInTheDocument();
      expect(region()).toBeNull();
      reply.resolve(done());
      expect(await screen.findByRole('region', { name: '次に頼めること' })).toBeInTheDocument();
    });

    it('送信に失敗したら文を残してまた出し、別の案で置き換えられる', async () => {
      await open(done());
      vi.mocked(sendMessage).mockRejectedValue(new ApiError('失敗しました', 500));
      await userEvent.click(screen.getByRole('button', { name: 'ロゴを入れる' }));
      await userEvent.click(screen.getByRole('button', { name: '送信' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('失敗しました');
      expect(composer()).toHaveValue('開始画面に、お店や会社のロゴを入れたいです。');
      await userEvent.click(screen.getByRole('button', { name: '見つけるゲームにする' }));
      expect(composer()).toHaveValue('置いた物を見つけて遊べるゲームにしてください。');
    });

    it('案と「ほかの案」を押しても、サーバーへ何も送らない', async () => {
      await open(done());
      vi.mocked(fetchProject).mockClear();
      vi.mocked(fetchShare).mockClear();
      const request = vi.spyOn(globalThis, 'fetch');
      await userEvent.click(screen.getByRole('button', { name: 'ほかの案' }));
      await userEvent.click(screen.getByRole('button', { name: '雪や紙吹雪を降らせる' }));
      expect(composer()).toHaveValue(
        '雪や紙吹雪のような周りの演出を付けたいです。雰囲気に合うものを提案してください。',
      );
      for (const call of [fetchProject, fetchShare, sendMessage, request]) {
        expect(call).not.toHaveBeenCalled();
      }
    });

    it('入れた文を送る前にその機能が別の所で付いても、次の案を出し、押すと置き換わる', async () => {
      await open(done({ uploads: [] }));
      await userEvent.click(screen.getByRole('button', { name: 'ロゴを入れる' }));
      const logo = { type: 'logo' as const, file: 'image-2.png', alt: '' };
      vi.mocked(uploadImage).mockResolvedValue(
        done({
          publishedVersion: 2,
          config: {
            ...editConfig,
            lp: { ...editConfig.lp, blocks: [logo, ...editConfig.lp.blocks] },
          },
        }),
      );
      await userEvent.upload(
        screen.getByLabelText('添付する画像'),
        new File(['x'], 'logo.png', { type: 'image/png' }),
      );
      await userEvent.click(
        await screen.findByRole('button', { name: '物を手に取って見られるようにする' }),
      );
      expect(screen.queryByRole('button', { name: 'ロゴを入れる' })).toBeNull();
      expect(composer()).toHaveValue('物を押すと、目の前で回しながら見られるようにしてください。');
    });

    it('自分で書いた文がある間は出さず、消すとまた出す', async () => {
      await open(done());
      await userEvent.type(composer(), '背景を');
      expect(region()).toBeNull();
      expect(composer()).toHaveValue('背景を');
      await userEvent.clear(composer());
      expect(region()).toBeInTheDocument();
      await userEvent.type(composer(), ' ');
      expect(region()).toBeInTheDocument();
    });

    it.each<[string, Partial<ProjectView>]>([
      ['書き出し前', { config: null, publishedVersion: 0 }],
      ['質問に回答待ち', { pendingQuestion: question }],
      ['返答待ち', { waiting: true }],
      ['再送が出ている', { needsRetry: true }],
      ['続けられない', { blockedReason: '別の経路で作ったプロジェクトです' }],
    ])('%s のときは出さない', async (_, overrides) => {
      await open(done(overrides));
      expect(region()).toBeNull();
    });

    describe('プレビューの物を押したとき（chat-point-object.md）', () => {
      const config = {
        ...editConfig,
        objects: editConfig.objects.map((o, i) => (i === 1 ? { ...o, label: 'りんご' } : o)),
      };
      const touch = (detail: unknown) =>
        act(() => {
          (
            screen.getByTitle('体験画面のプレビュー') as HTMLIFrameElement
          ).contentWindow?.dispatchEvent(new CustomEvent('ar-touch-object', { detail }));
        });
      const asked = () => screen.queryByRole('region', { name: '「りんご」を直す' });

      it('その物の頼み方に替わり、押すと、どの物かを書いた文が入る。送信はしない（R1・R3）', async () => {
        await open(done({ config }));
        touch(1);
        expect(region()).toBeNull();
        expect(asked()).toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', { name: '大きくする' }));
        expect(composer()).toHaveValue('「りんご」（2 番目の物）を、いまより大きくしてください。');
        expect(composer()).toHaveFocus();
        expect(composer().selectionStart).toBe(composer().value.length);
        await userEvent.click(screen.getByRole('button', { name: '小さくする' }));
        expect(composer()).toHaveValue('「りんご」（2 番目の物）を、いまより小さくしてください。');
        expect(sendMessage).not.toHaveBeenCalled();
      });

      it('画像トラッキングでは、押した部品の頼み方に替わる（chat-point-part.md の R1・R3）', async () => {
        await open(done({ config: itConfig }));
        touch(1);
        expect(screen.getByRole('region', { name: '「新発売」を直す' })).toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', { name: '文を変える' }));
        expect(composer()).toHaveValue(
          '「新発売」（2 番目の部品）の見出しと文を変えたいです。新しい内容は、',
        );
        await userEvent.type(composer(), '本日発売');
        vi.mocked(sendMessage).mockResolvedValue(done({ config: itConfig }));
        await userEvent.click(screen.getByRole('button', { name: '送信' }));
        // 順番で部品を指すので、押したときの版も送る（R3）
        expect(vi.mocked(sendMessage).mock.calls[0]?.[1]).toEqual({
          kind: 'text',
          text: '「新発売」（2 番目の部品）の見出しと文を変えたいです。新しい内容は、本日発売',
          baseVersion: 1,
        });
      });

      it('別の物を押すと、その物の最初の案に替わる。「閉じる」で次に頼めることに戻る（R5）', async () => {
        await open(done({ config }));
        touch(0);
        await userEvent.click(screen.getByRole('button', { name: 'ほかの案' }));
        expect(screen.queryByRole('button', { name: '色を変える' })).toBeNull();
        touch(1);
        expect(asked()).toBeInTheDocument();
        expect(screen.getByRole('button', { name: '色を変える' })).toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', { name: '閉じる' }));
        expect(asked()).toBeNull();
        expect(region()).toBeInTheDocument();
        expect(composer()).toHaveFocus();
      });

      it('文を送ると、書き出し直さなくても元に戻る（R5）', async () => {
        await open(done({ config }));
        touch(1);
        vi.mocked(sendMessage).mockResolvedValue(done({ config }));
        await userEvent.click(screen.getByRole('button', { name: '大きくする' }));
        await userEvent.click(screen.getByRole('button', { name: '送信' }));
        expect(await screen.findByRole('region', { name: '次に頼めること' })).toBeInTheDocument();
        expect(asked()).toBeNull();
      });

      const editorDone = async (type: string) => {
        await open(done({ config }));
        touch(1);
        await userEvent.click(screen.getByRole('button', { name: 'ほかの案' }));
        await userEvent.click(screen.getByRole('button', { name: 'この物を消す' }));
        if (type !== '') await userEvent.type(composer(), type);
        vi.mocked(uploadImage).mockResolvedValue(done({ config, publishedVersion: 2 }));
        await userEvent.upload(
          screen.getByLabelText('添付する画像'),
          new File(['x'], 'logo.png', { type: 'image/png' }),
        );
        await waitFor(() =>
          expect(screen.getByTitle('LP のプレビュー')).toHaveAttribute('src', '/ar/p1/?v=2'),
        );
      };

      it('送る前に別の所で書き出し直したら、入れたままの文は消す（順番が別の物を指しうる。R5）', async () => {
        await editorDone('');
        expect(composer()).toHaveValue('');
        expect(region()).toBeInTheDocument();
      });

      it('入れた文に書き足していたら、書き出し直しても残す（R5）', async () => {
        await editorDone('急ぎです');
        expect(composer()).toHaveValue(
          '「りんご」（2 番目の物）を消してください。ほかの物はそのままにしてください。急ぎです',
        );
      });

      it('別のタブで書き出し直した後に送ると、サーバーが断り、文を消して理由を出す（R5）', async () => {
        await open(done({ config }));
        touch(1);
        await userEvent.click(screen.getByRole('button', { name: '大きくする' }));
        vi.mocked(sendMessage).mockRejectedValue(new ApiError(STALE_OBJECT, 409));
        vi.mocked(fetchProject).mockResolvedValue(done({ config, publishedVersion: 2 }));
        await userEvent.click(screen.getByRole('button', { name: '送信' }));
        expect(await screen.findByText(STALE_OBJECT)).toBeInTheDocument();
        expect(sendMessage).toHaveBeenCalledExactlyOnceWith('p1', {
          kind: 'text',
          text: '「りんご」（2 番目の物）を、いまより大きくしてください。',
          baseVersion: 1,
        });
        expect(composer()).toHaveValue('');
      });

      it('別のタブの確定を Claude が受け取っている間に送っても、文が消えた理由を出す（R5）', async () => {
        await open(done({ config }));
        touch(1);
        await userEvent.click(screen.getByRole('button', { name: '大きくする' }));
        vi.mocked(sendMessage).mockRejectedValue(new ApiError('前の返答を待っています', 409));
        vi.mocked(fetchProject).mockResolvedValue(
          done({ config, publishedVersion: 2, waiting: true }),
        );
        await userEvent.click(screen.getByRole('button', { name: '送信' }));
        expect(await screen.findByText(STALE_OBJECT)).toBeInTheDocument();
        expect(composer()).toHaveValue('');
      });

      it('物を指す文を書き足した・直したときも版を付けて送り、断られた後に送り直しても同じ版を付ける（R5）', async () => {
        await open(done({ config }));
        touch(1);
        await userEvent.click(screen.getByRole('button', { name: '大きくする' }));
        await userEvent.type(composer(), '{Backspace}{Backspace}{Backspace}{Backspace}{Backspace}');
        await userEvent.type(composer(), 'たい');
        const text = '「りんご」（2 番目の物）を、いまより大きくしてたい';
        vi.mocked(sendMessage).mockRejectedValue(new ApiError(STALE_OBJECT, 409));
        vi.mocked(fetchProject).mockResolvedValue(done({ config, publishedVersion: 2 }));
        for (const count of [1, 2]) {
          await userEvent.click(screen.getByRole('button', { name: '送信' }));
          await waitFor(() => expect(sendMessage).toHaveBeenCalledTimes(count));
          expect(await screen.findByText(STALE_OBJECT)).toBeInTheDocument();
          expect(sendMessage).toHaveBeenLastCalledWith('p1', {
            kind: 'text',
            text,
            baseVersion: 1,
          });
          expect(composer()).toHaveValue(text);
        }
      });

      it('入力欄を空にした後に書いた文も、「2 番目の物」とあれば版を付ける（元に戻した文と見分けられない。R5）', async () => {
        await open(done({ config }));
        touch(1);
        await userEvent.click(screen.getByRole('button', { name: '大きくする' }));
        await userEvent.clear(composer());
        await userEvent.type(composer(), '2 番目の物を赤く');
        vi.mocked(sendMessage).mockResolvedValue(done({ config }));
        await userEvent.click(screen.getByRole('button', { name: '送信' }));
        expect(sendMessage).toHaveBeenCalledExactlyOnceWith('p1', {
          kind: 'text',
          text: '2 番目の物を赤く',
          baseVersion: 1,
        });
      });

      it('入力欄を空にした後に、入れた文を戻して直しても、版を付けて送る（R5）', async () => {
        await open(done({ config }));
        touch(1);
        await userEvent.click(screen.getByRole('button', { name: '大きくする' }));
        const picked = composer().value;
        await userEvent.clear(composer());
        fireEvent.change(composer(), { target: { value: picked } });
        const text = picked.replace('いまより', '2 倍に');
        fireEvent.change(composer(), { target: { value: text } });
        vi.mocked(sendMessage).mockResolvedValue(done({ config }));
        await userEvent.click(screen.getByRole('button', { name: '送信' }));
        expect(sendMessage).toHaveBeenCalledExactlyOnceWith('p1', {
          kind: 'text',
          text,
          baseVersion: 1,
        });
      });

      it.each([
        ['入れた文が消えた', ''],
        ['書き足した文を自分で空にした', '急ぎです'],
      ])('書き出し直した後、%s ら、自分で書いた文は版を付けずに送る（R5）', async (_, added) => {
        await editorDone(added);
        await userEvent.clear(composer());
        await userEvent.type(composer(), '2 番目の物を赤く');
        vi.mocked(sendMessage).mockResolvedValue(done({ config, publishedVersion: 2 }));
        await userEvent.click(screen.getByRole('button', { name: '送信' }));
        expect(sendMessage).toHaveBeenCalledExactlyOnceWith('p1', {
          kind: 'text',
          text: '2 番目の物を赤く',
        });
      });

      it('送った後に自分で書いた文は、「2 番目の物」とあっても版を付けない（R5）', async () => {
        await open(done({ config }));
        touch(1);
        await userEvent.click(screen.getByRole('button', { name: '大きくする' }));
        vi.mocked(sendMessage).mockResolvedValue(done({ config, publishedVersion: 2 }));
        await userEvent.click(screen.getByRole('button', { name: '送信' }));
        await waitFor(() => expect(composer()).toHaveValue(''));
        await userEvent.type(composer(), '2 番目の物を赤く');
        await userEvent.click(screen.getByRole('button', { name: '送信' }));
        expect(sendMessage).toHaveBeenLastCalledWith('p1', {
          kind: 'text',
          text: '2 番目の物を赤く',
        });
      });

      it('入れた文から物を指す所を消したら、版を付けずに送る（R5）', async () => {
        await open(done({ config }));
        touch(1);
        await userEvent.click(screen.getByRole('button', { name: '大きくする' }));
        fireEvent.change(composer(), { target: { value: '背景を海に' } });
        vi.mocked(sendMessage).mockResolvedValue(done({ config }));
        await userEvent.click(screen.getByRole('button', { name: '送信' }));
        expect(sendMessage).toHaveBeenCalledExactlyOnceWith('p1', {
          kind: 'text',
          text: '背景を海に',
        });
      });

      it('自分で書いた文がある間に押しても替わらず、文を消した後も出ない（R6）', async () => {
        await open(done({ config }));
        await userEvent.type(composer(), '背景を');
        touch(1);
        expect(asked()).toBeNull();
        expect(composer()).toHaveValue('背景を');
        await userEvent.clear(composer());
        expect(asked()).toBeNull();
        expect(region()).toBeInTheDocument();
      });

      it('返答を待つ間に押しても、返答が届いた後に出ない（R6）', async () => {
        await open(done({ config }));
        const reply = deferred<ProjectView>();
        vi.mocked(sendMessage).mockReturnValue(reply.promise);
        await userEvent.type(composer(), 'こんにちは');
        await userEvent.click(screen.getByRole('button', { name: '送信' }));
        expect(await screen.findByText('考えています…')).toBeInTheDocument();
        touch(1);
        reply.resolve(done({ config }));
        expect(await screen.findByRole('region', { name: '次に頼めること' })).toBeInTheDocument();
        expect(asked()).toBeNull();
      });

      it('いつもの案の文に替えていたら、書き出し直しても残す（R5）', async () => {
        await open(done({ config }));
        touch(1);
        await userEvent.click(screen.getByRole('button', { name: '大きくする' }));
        await userEvent.click(screen.getByRole('button', { name: '閉じる' }));
        await userEvent.click(screen.getByRole('button', { name: 'ロゴを入れる' }));
        vi.mocked(uploadImage).mockResolvedValue(done({ config, publishedVersion: 2 }));
        await userEvent.upload(
          screen.getByLabelText('添付する画像'),
          new File(['x'], 'logo.png', { type: 'image/png' }),
        );
        await waitFor(() =>
          expect(screen.getByTitle('LP のプレビュー')).toHaveAttribute('src', '/ar/p1/?v=2'),
        );
        expect(composer()).toHaveValue('開始画面に、お店や会社のロゴを入れたいです。');
      });

      it('物を指していない知らせは無視する（R8）', async () => {
        await open(done({ config }));
        for (const detail of [99, 0.5, null, { index: 1 }]) touch(detail);
        expect(region()).toBeInTheDocument();
      });

      it.each<[string, Partial<ProjectView>]>([
        ['質問に回答待ち', { pendingQuestion: question }],
        ['返答待ち', { waiting: true }],
        ['再送が出ている', { needsRetry: true }],
        ['続けられない', { blockedReason: '別の経路で作ったプロジェクトです' }],
      ])('%s のときは出さない（R6）', async (_, overrides) => {
        await open(done({ config, ...overrides }));
        touch(1);
        expect(asked()).toBeNull();
      });
    });
  });
});
