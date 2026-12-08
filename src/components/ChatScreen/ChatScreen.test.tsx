import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { editConfig, editUploads } from '../../../test/editConfig';
import { stubMatchMedia } from '../../../test/matchMedia';
import {
  addImage,
  confirmEdit,
  fetchProject,
  fetchShare,
  sendMessage,
  uploadImage,
} from '../../lib/api/projects';
import type { ProjectView, Question } from '../../lib/projects/types';
import { EMPTY_USAGE } from '../../lib/projects/usage';
import {
  BAD_IMAGE,
  ChatScreen,
  LP_BAD_IMAGE,
  MAX_LP_IMAGE_BYTES,
  MAX_TEXT_LENGTH,
  MAX_UPLOAD_BYTES,
  POLL_INTERVAL_MS,
  TEXT_TOO_LONG,
} from './ChatScreen';

vi.mock('../../lib/api/projects', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  fetchProject: vi.fn(),
  fetchShare: vi.fn(),
  sendMessage: vi.fn(),
  uploadImage: vi.fn(),
  confirmEdit: vi.fn(),
  addImage: vi.fn(),
}));

// A2UI の描画は QuestionCard のテストで見る。ここでは回答を渡す口だけにする
const answerText = vi.hoisted(() => ({ value: '' }));
vi.mock('../QuestionCard/QuestionCard', () => ({
  QuestionCard: ({
    question,
    disabled,
    onAnswer,
  }: {
    question: Question;
    disabled: boolean;
    onAnswer: (a: object) => void;
  }) => (
    <button
      type="button"
      disabled={disabled}
      onClick={() =>
        onAnswer({ questionId: question.id, choices: ['night'], text: answerText.value })
      }
    >
      {`質問カード:${question.text}`}
    </button>
  ),
}));

const { ApiError } =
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
    backend: 'api',
    usage: EMPTY_USAGE,
    waiting: false,
    blockedReason: null,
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

beforeEach(() => {
  answerText.value = '';
  vi.mocked(fetchProject).mockReset();
  vi.mocked(sendMessage).mockReset();
  vi.mocked(uploadImage).mockReset();
  vi.mocked(confirmEdit).mockReset();
  vi.mocked(addImage).mockReset();
  vi.mocked(fetchShare).mockReset().mockResolvedValue(share);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

/** 要素が入っている会話の行（または待ち状態）に出ている、キャラクターのアイコンの画像 */
const avatarOf = (element: HTMLElement) =>
  (element.closest('li') ?? element.closest('.row'))?.querySelector('img')?.getAttribute('src') ??
  null;

describe('ChatScreen', () => {
  it('作った直後のプロジェクトは会話を始め、返答が来るまで待ち状態にする', async () => {
    vi.mocked(fetchProject).mockResolvedValue(project());
    const reply = deferred<ProjectView>();
    vi.mocked(sendMessage).mockReturnValue(reply.promise);
    render(<ChatScreen projectId="p1" />);
    expect(screen.getByText('読み込み中…')).toBeInTheDocument();
    expect(await screen.findByRole('status')).toHaveTextContent(/^考えています…$/);
    expect(avatarOf(screen.getByRole('status'))).toBe('/character/thinking.png');
    expect(sendMessage).toHaveBeenCalledWith('p1', { kind: 'start' });
    expect(screen.getByRole('button', { name: '画像を添付' })).toBeDisabled();
    expect(screen.getByRole('heading', { name: '無題' })).toBeInTheDocument();
    expect(screen.getByText('設定が決まると、ここにプレビューが出ます')).toBeInTheDocument();

    reply.resolve(started);
    expect(await screen.findByText('こんにちは')).toHaveClass('bubble', 'assistant');
    expect(avatarOf(screen.getByText('こんにちは'))).toBe('/character/normal.png');
    expect(avatarOf(screen.getByRole('button', { name: '質問カード:時間帯は？' }))).toBe(
      '/character/normal.png',
    );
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
    expect(screen.getByRole('link', { name: '← 一覧' })).toHaveClass('back');
    expect(screen.getByText('夜')).toHaveClass('bubble', 'user');
    expect(screen.getByText('時間帯は？')).toHaveClass('questionText');
    expect(screen.getByText('時間帯は？').parentElement).toHaveClass('bubble', 'assistant');
    expect(screen.getByText('飛ばした質問').nextSibling).toHaveTextContent(
      '（答えずに先へ進みました）',
    );
    expect(screen.getAllByText('（答えずに先へ進みました）')).toHaveLength(1);
    expect(screen.getByText('360 度画像（4096×2048）をアップロードしました')).toHaveClass('notice');
    expect(screen.getByText('前のエラー')).toHaveClass('timelineError');
    expect(avatarOf(screen.getByText('時間帯は？'))).toBe('/character/normal.png');
    expect(avatarOf(screen.getByText('飛ばした質問'))).toBe('/character/normal.png');
    expect(avatarOf(screen.getByText('夜'))).toBeNull();
    expect(avatarOf(screen.getByText('360 度画像（4096×2048）をアップロードしました'))).toBeNull();
    expect(avatarOf(screen.getByText('前のエラー'))).toBeNull();
    expect(screen.getByTitle('LP のプレビュー')).toHaveAttribute('src', '/ar/p1/?v=2');
    expect(await screen.findByRole('link', { name: share.url })).toBeInTheDocument();
    expect(fetchShare).toHaveBeenCalledWith('p1', expect.any(AbortSignal));
    expect(sendMessage).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: '再送' })).toBeNull();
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
    const box = await screen.findByRole('region', { name: 'Claude の使用量' });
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

  it('入力欄に例と送信のショートカットの案内を出す', async () => {
    vi.mocked(fetchProject).mockResolvedValue(started);
    render(<ChatScreen projectId="p1" />);
    const input = await screen.findByLabelText('メッセージ');
    expect(input).toHaveAttribute(
      'placeholder',
      '例: 渋谷の夜景の 360 度写真で、見上げると星が出る AR を作りたい',
    );
    const hint = screen.getByText('Cmd / Ctrl + Enter で送信');
    expect(input).toHaveAttribute('aria-describedby', hint.id);
  });

  it.each([
    ['Ctrl', '{Control>}{Enter}{/Control}'],
    ['Cmd', '{Meta>}{Enter}{/Meta}'],
  ])('%s + Enter で送信できる', async (_name, keys) => {
    vi.mocked(fetchProject).mockResolvedValue(started);
    vi.mocked(sendMessage).mockResolvedValue(started);
    render(<ChatScreen projectId="p1" />);
    const input = await screen.findByLabelText('メッセージ');
    await userEvent.type(input, '森の中にしたい');
    await userEvent.keyboard(keys);
    expect(sendMessage).toHaveBeenCalledWith('p1', { kind: 'text', text: '森の中にしたい' });
    await waitFor(() => expect(input).toHaveValue(''));
  });

  it('Enter だけでは送らず、改行になる', async () => {
    vi.mocked(fetchProject).mockResolvedValue(started);
    render(<ChatScreen projectId="p1" />);
    const input = await screen.findByLabelText('メッセージ');
    await userEvent.type(input, '一行目{Enter}二行目');
    expect(sendMessage).not.toHaveBeenCalled();
    expect(input).toHaveValue('一行目\n二行目');
  });

  it('空のときは Ctrl + Enter でも送らない', async () => {
    vi.mocked(fetchProject).mockResolvedValue(started);
    render(<ChatScreen projectId="p1" />);
    const input = await screen.findByLabelText('メッセージ');
    await userEvent.type(input, '  ');
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('待ち状態では Ctrl + Enter でも送らない', async () => {
    vi.mocked(fetchProject).mockResolvedValue(project({ ...started, waiting: true }));
    render(<ChatScreen projectId="p1" />);
    const input = await screen.findByLabelText('メッセージ');
    await userEvent.type(input, 'こんにちは');
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    expect(sendMessage).not.toHaveBeenCalled();
    expect(input).toHaveValue('こんにちは');
  });

  it('Ctrl / Cmd と Enter 以外のキーの組み合わせは何もしない（ブラウザの既定の動きを止めない）', async () => {
    vi.mocked(fetchProject).mockResolvedValue(started);
    render(<ChatScreen projectId="p1" />);
    const input = await screen.findByLabelText('メッセージ');
    await userEvent.type(input, 'こんにちは');
    // fireEvent は、既定の動きが止められていなければ true を返す
    expect(fireEvent.keyDown(input, { key: 'a', ctrlKey: true })).toBe(true);
    expect(fireEvent.keyDown(input, { key: 'Enter' })).toBe(true);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('Ctrl + Enter は、送れないときも改行を入れさせない', async () => {
    vi.mocked(fetchProject).mockResolvedValue(project({ ...started, waiting: true }));
    render(<ChatScreen projectId="p1" />);
    const input = await screen.findByLabelText('メッセージ');
    await userEvent.type(input, 'こんにちは');
    expect(fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true })).toBe(false);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('Safari は変換を確定する Enter を isComposing なしの keyCode 229 で送るので、これも送らない', async () => {
    vi.mocked(fetchProject).mockResolvedValue(started);
    render(<ChatScreen projectId="p1" />);
    const input = await screen.findByLabelText('メッセージ');
    await userEvent.type(input, 'もり');
    expect(fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true, keyCode: 229 })).toBe(true);
    expect(fireEvent.keyDown(input, { key: 'Enter', metaKey: true, keyCode: 229 })).toBe(true);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('日本語の変換中の Ctrl + Enter は送らない', async () => {
    vi.mocked(fetchProject).mockResolvedValue(started);
    render(<ChatScreen projectId="p1" />);
    const input = await screen.findByLabelText('メッセージ');
    await userEvent.type(input, 'もり');
    // 変換の確定に使われるキーなので、既定の動きも止めない
    expect(fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true, isComposing: true })).toBe(true);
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
    expect(avatarOf(screen.getByRole('alert'))).toBeNull();
    expect(input).toHaveValue('こんにちは');
    expect(screen.getByRole('button', { name: '送信' })).toBeEnabled();
    expect(console.error).toHaveBeenCalled();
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
    expect(await screen.findByRole('status')).toHaveTextContent('考えています…');
    expect(avatarOf(screen.getByRole('status'))).toBe('/character/thinking.png');
    // 待ちの間も、他の Bot の発言（回答待ちの質問カード）は通常の表情のまま
    expect(avatarOf(screen.getByRole('button', { name: '質問カード:時間帯は？' }))).toBe(
      '/character/normal.png',
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: '送信' })).toBeDisabled();
    expect(fetchProject).toHaveBeenLastCalledWith('p1');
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
    vi.mocked(sendMessage).mockRejectedValue(new ApiError('通信に失敗しました', 500));
    render(<ChatScreen projectId="p1" />);
    const input = await screen.findByLabelText('メッセージ');
    await userEvent.type(input, 'こんにちは');
    await userEvent.click(screen.getByRole('button', { name: '送信' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('通信に失敗しました');
    expect(fetchProject).toHaveBeenCalledTimes(1);
  });

  it('Error 以外の失敗は通信失敗の文言にする', async () => {
    vi.mocked(fetchProject).mockResolvedValue(started);
    vi.mocked(sendMessage).mockRejectedValue('boom');
    render(<ChatScreen projectId="p1" />);
    await userEvent.click(await screen.findByRole('button', { name: '質問カード:時間帯は？' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '通信に失敗しました。もう一度お試しください',
    );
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
    expect(uploadImage).toHaveBeenCalledWith('p1', file, null);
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
    await waitFor(() => expect(uploadImage).toHaveBeenCalledWith('p1', unknown, null));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('JPEG / PNG でないか 10 MB を超える画像は送らずに文言を出す', async () => {
    vi.mocked(fetchProject).mockResolvedValue(started);
    render(<ChatScreen projectId="p1" />);
    const input = await screen.findByLabelText('添付する画像');
    await userEvent.upload(input, new File(['a'], 'a.gif', { type: 'image/gif' }), {
      applyAccept: false,
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(BAD_IMAGE);
    expect(BAD_IMAGE).toBe('JPEG か PNG の 10 MB 以下の画像を選んでください');

    const big = new File(['a'], 'big.png', { type: 'image/png' });
    Object.defineProperty(big, 'size', { value: MAX_UPLOAD_BYTES + 1 });
    await userEvent.upload(input, big);
    const exact = new File(['a'], 'ok.png', { type: 'image/png' });
    Object.defineProperty(exact, 'size', { value: MAX_UPLOAD_BYTES });
    vi.mocked(uploadImage).mockResolvedValue(started);
    expect(uploadImage).not.toHaveBeenCalled();
    await userEvent.upload(input, exact);
    expect(uploadImage).toHaveBeenCalledWith('p1', exact, null);
    expect(MAX_UPLOAD_BYTES).toBe(10 * 1024 * 1024);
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
      expect(avatarOf(screen.getByRole('region', { name: '画像の依頼' }))).toBe(
        '/character/normal.png',
      );
      expect(screen.queryByRole('button', { name: /質問カード/ })).toBeNull();
      const file = new File(['png'], 'logo.png', { type: 'image/png' });
      await userEvent.upload(screen.getByLabelText('依頼された画像'), file);
      expect(uploadImage).toHaveBeenCalledWith('p1', file, 'toolu_card');
      await waitFor(() => expect(screen.queryByRole('region', { name: '画像の依頼' })).toBeNull());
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

    it('LP の画像に使えない種類・5 MB を超える画像は送らずに文言を出す（カードは残す）', async () => {
      vi.mocked(fetchProject).mockResolvedValue(asked);
      vi.mocked(uploadImage).mockResolvedValue(asked);
      render(<ChatScreen projectId="p1" />);
      const input = await screen.findByLabelText('依頼された画像');
      await userEvent.upload(input, new File(['a'], 'a.gif', { type: 'image/gif' }), {
        applyAccept: false,
      });
      expect(await screen.findByRole('alert')).toHaveTextContent(LP_BAD_IMAGE);
      expect(LP_BAD_IMAGE).toBe(
        'LP の画像は JPEG か PNG の 5 MB 以下・4096×4096 画素以下にしてください',
      );
      const big = new File(['a'], 'big.png', { type: 'image/png' });
      Object.defineProperty(big, 'size', { value: MAX_LP_IMAGE_BYTES + 1 });
      await userEvent.upload(input, big);
      expect(uploadImage).not.toHaveBeenCalled();
      expect(screen.getByRole('region', { name: '画像の依頼' })).toBeInTheDocument();
      const exact = new File(['a'], 'ok.png', { type: 'image/png' });
      Object.defineProperty(exact, 'size', { value: MAX_LP_IMAGE_BYTES });
      await userEvent.upload(input, exact);
      expect(uploadImage).toHaveBeenCalledWith('p1', exact, 'toolu_card');
      await waitFor(() => expect(screen.getByRole('button', { name: '画像を選ぶ' })).toBeEnabled());
      const jpeg = new File(['a'], 'ok.jpg', { type: 'image/jpeg' });
      await userEvent.upload(input, jpeg);
      await waitFor(() => expect(uploadImage).toHaveBeenCalledTimes(2));
      expect(vi.mocked(uploadImage).mock.calls[1]?.[1]).toBe(jpeg);
      expect(MAX_LP_IMAGE_BYTES).toBe(5 * 1024 * 1024);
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
    expect(screen.queryByText('スマホで開く')).toBeNull();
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
    expect(await screen.findByText('生成ページを LAN に公開する準備をしています')).toBeVisible();
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS - 500);
    expect(fetchShare).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(500);
    await waitFor(() => expect(console.error).toHaveBeenCalledWith(cause));
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    await waitFor(() => expect(fetchShare).toHaveBeenCalledTimes(3));
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    expect(await screen.findByText('スマホで開く')).toBeVisible();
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
    expect(await screen.findByRole('status')).toHaveTextContent('考えています…');
    expect(avatarOf(screen.getByRole('status'))).toBe('/character/thinking.png');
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
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 2);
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
    expect(avatarOf(screen.getByText(reason))).toBeNull();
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
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 2);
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
      expect(screen.getByRole('status')).toHaveTextContent('考えています…');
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
      expect(await screen.findByRole('alert')).toHaveTextContent(BAD_IMAGE);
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
      expect(addImage).toHaveBeenCalledWith('p1', expect.any(File), 'lp');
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
});
