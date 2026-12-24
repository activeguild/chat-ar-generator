import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { editConfig, editUploads } from '../../../test/editConfig';
import { stubMatchMedia } from '../../../test/matchMedia';
import { stubScrollBox } from '../../../test/scrollBox';
import { fetchProject, fetchShare, uploadImage } from '../../lib/api/projects';
import type { ProjectView, Question } from '../../lib/projects/types';
import { EMPTY_USAGE } from '../../lib/projects/usage';
import { ChatScreen } from './ChatScreen';

vi.mock('../../lib/api/projects', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  fetchProject: vi.fn(),
  fetchShare: vi.fn(),
  uploadImage: vi.fn(),
}));

const png = new File(['a'], 'a.png', { type: 'image/png' });
const jpeg = new File(['b'], 'b.jpg', { type: 'image/jpeg' });
const pdf = new File(['c'], 'c.pdf', { type: 'application/pdf' });

const base: ProjectView = {
  id: 'p1',
  createdAt: '2026-12-24T00:00:00.000Z',
  updatedAt: '2026-12-24T00:00:00.000Z',
  title: '夜の森',
  config: null,
  publishedVersion: 0,
  pendingQuestion: null,
  timeline: [{ kind: 'assistant', text: 'こんにちは' }],
  needsRetry: false,
  uploads: [],
  media: [],
  versions: [],
  restoring: null,
  backend: 'api',
  usage: EMPTY_USAGE,
  waiting: false,
  blockedReason: null,
  awaitingStart: false,
};
const card: Question = {
  id: 'toolu_card',
  text: 'ロゴの画像を送ってください',
  options: [],
  multiple: false,
  allowText: false,
  image: true,
};
const asked: ProjectView = {
  ...base,
  pendingQuestion: card,
  timeline: [{ kind: 'question', question: card, answer: null }],
};
const received: ProjectView = {
  ...base,
  timeline: [...base.timeline, { kind: 'notice', text: '画像をアップロードしました' }],
};

const transfer = (files: File[], folder = false) => ({
  types: ['Files'],
  files,
  items: files.map(() => ({ webkitGetAsEntry: () => ({ isDirectory: folder }) })),
});
const drop = (files: File[], folder = false) => {
  fireEvent.dragEnter(document.body, { dataTransfer: transfer(files, folder) });
  fireEvent.drop(document.body, { dataTransfer: transfer(files, folder) });
};
const paste = (files: File[], target: Element = document.body) =>
  fireEvent.paste(target, { clipboardData: { ...transfer(files), getData: () => '' } });
const sendButton = () => screen.getByRole('button', { name: 'この画像を送る' });

async function open(project: ProjectView) {
  vi.mocked(fetchProject).mockResolvedValue(project);
  render(<ChatScreen projectId="p1" />);
  return screen.findByLabelText('メッセージ');
}

/** 送信を始めて、終わらせる関数を返す */
function pendingUpload() {
  let finish!: (project: ProjectView) => void;
  vi.mocked(uploadImage).mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  return (project: ProjectView) => act(async () => finish(project));
}

beforeEach(() => {
  stubScrollBox({ scrollHeight: 1000, clientHeight: 300 });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.mocked(fetchProject).mockReset();
  vi.mocked(uploadImage).mockReset().mockResolvedValue(received);
  vi.mocked(fetchShare).mockReset().mockResolvedValue(null);
  URL.createObjectURL = vi.fn((file: File) => `blob:${file.name}`) as typeof URL.createObjectURL;
  URL.revokeObjectURL = vi.fn();
});

describe('画像を落とす', () => {
  it('ドラッグしている間は案内を出し、落とすと「画像を添付」と同じに送る', async () => {
    await open(base);
    expect(screen.getByText('画像は、落とすか貼り付けても送れます')).toBeInTheDocument();
    fireEvent.dragEnter(document.body, { dataTransfer: transfer([png]) });
    expect(screen.getByText('ここに落とすと送れます')).toBeInTheDocument();
    fireEvent.drop(document.body, { dataTransfer: transfer([png]) });
    expect(uploadImage).toHaveBeenCalledExactlyOnceWith('p1', png, null, 'background');
    expect(screen.queryByText('ここに落とすと送れます')).toBeNull();
    expect(await screen.findByText('画像をアップロードしました')).toBeInTheDocument();
  });

  it('画像のカードが待っていれば、その質問への答えとして送る', async () => {
    await open(asked);
    drop([png]);
    expect(uploadImage).toHaveBeenCalledExactlyOnceWith('p1', png, 'toolu_card', 'lp');
    await waitFor(() => expect(screen.queryByRole('region', { name: '画像の依頼' })).toBeNull());
  });

  it('動画のカードが待っていても、画像は「画像を添付」と同じに送る', async () => {
    await open({ ...asked, pendingQuestion: { ...card, purpose: 'video' } });
    drop([png]);
    expect(uploadImage).toHaveBeenCalledExactlyOnceWith('p1', png, null, 'background');
    await screen.findByText('画像をアップロードしました');
  });

  it('送れないものは送らずに理由を出す', async () => {
    await open(base);
    drop([png, jpeg]);
    expect(screen.getByRole('alert')).toHaveTextContent('ファイルは 1 つずつ送ってください');
    drop([png], true);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'フォルダは送れません。画像を送ってください',
    );
    drop([pdf]);
    expect(screen.getByRole('alert')).toHaveTextContent('JPEG か PNG の画像を選んでください');
    expect(uploadImage).not.toHaveBeenCalled();
  });

  it('返答を待っている間は「いまは送れません」と出し、送らない', async () => {
    const finish = pendingUpload();
    await open(base);
    drop([png]);
    fireEvent.dragEnter(document.body, { dataTransfer: transfer([jpeg]) });
    expect(screen.getByText('いまは送れません')).toBeInTheDocument();
    fireEvent.drop(document.body, { dataTransfer: transfer([jpeg]) });
    await finish(received);
    expect(uploadImage).toHaveBeenCalledTimes(1);
  });

  it('続けられないプロジェクトでは送らない', async () => {
    await open({ ...base, blockedReason: '別の経路で作ったプロジェクトです' });
    fireEvent.dragEnter(document.body, { dataTransfer: transfer([png]) });
    expect(screen.getByText('いまは送れません')).toBeInTheDocument();
    drop([png]);
    paste([png]);
    expect(uploadImage).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'この画像を送る' })).toBeNull();
  });

  it('編集画面を開いている間は、落としても貼り付けても送らない', async () => {
    stubMatchMedia(true);
    await open({ ...base, config: editConfig, publishedVersion: 1, uploads: editUploads });
    await userEvent.click(screen.getByRole('button', { name: 'LP を編集' }));
    fireEvent.dragEnter(document.body, { dataTransfer: transfer([png]) });
    expect(screen.getByText('編集画面では送れません')).toBeInTheDocument();
    drop([png]);
    paste([png]);
    expect(uploadImage).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'この画像を送る' })).toBeNull();
  });
});

describe('画像を貼り付ける', () => {
  it('すぐには送らずに見せ、「この画像を送る」で送って消す。書きかけの文は残す', async () => {
    const composer = await open(base);
    await userEvent.type(composer, '書きかけ');
    paste([png], composer);
    expect(screen.getByRole('img', { name: '貼り付けた画像の見本' })).toHaveAttribute(
      'src',
      'blob:a.png',
    );
    expect(uploadImage).not.toHaveBeenCalled();
    await userEvent.click(sendButton());
    expect(uploadImage).toHaveBeenCalledExactlyOnceWith('p1', png, null, 'background');
    expect(await screen.findByText('画像をアップロードしました')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'この画像を送る' })).toBeNull();
    expect(composer).toHaveValue('書きかけ');
    expect(composer).toHaveFocus();
  });

  it('カードが待っていれば、その質問への答えとして送る', async () => {
    await open(asked);
    paste([png]);
    await userEvent.click(sendButton());
    expect(uploadImage).toHaveBeenCalledExactlyOnceWith('p1', png, 'toolu_card', 'lp');
  });

  it('「やめる」で消え、カーソルがメッセージの欄に戻る', async () => {
    const composer = await open(base);
    paste([png]);
    await userEvent.click(screen.getByRole('button', { name: 'やめる' }));
    expect(screen.queryByRole('img', { name: '貼り付けた画像の見本' })).toBeNull();
    expect(composer).toHaveFocus();
    expect(uploadImage).not.toHaveBeenCalled();
  });

  it.each(['この画像を送る', 'やめる'])(
    '「%s」を Enter で押し続けても、メッセージの欄に改行が入らない',
    async (name) => {
      const composer = await open(base);
      paste([png]);
      await userEvent.click(screen.getByRole('button', { name }));
      expect(composer).toHaveFocus();
      // fireEvent は、既定の動き（改行）を止めたときに false を返す
      expect(fireEvent.keyDown(composer, { key: 'Enter', repeat: true })).toBe(false);
      expect(fireEvent.keyDown(composer, { key: 'Enter' })).toBe(true);
    },
  );

  it('もう一度貼り付けると、新しい画像に入れ替わる', async () => {
    await open(base);
    paste([png]);
    paste([jpeg]);
    await userEvent.click(sendButton());
    expect(uploadImage).toHaveBeenCalledExactlyOnceWith('p1', jpeg, null, 'background');
  });

  it('送信に失敗したら残し、もう一度送れる', async () => {
    vi.mocked(uploadImage).mockRejectedValueOnce(new Error('送れませんでした'));
    await open(base);
    paste([png]);
    await userEvent.click(sendButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('送れませんでした');
    await userEvent.click(sendButton());
    expect(uploadImage).toHaveBeenCalledTimes(2);
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'この画像を送る' })).toBeNull(),
    );
  });

  it('待っている間に貼り付けた画像は、待ち終わるまで送れず、前の画像が送れても残る', async () => {
    const finish = pendingUpload();
    await open(base);
    paste([png]);
    await userEvent.click(sendButton());
    paste([jpeg]);
    expect(sendButton()).toBeDisabled();
    await finish(received);
    expect(sendButton()).toBeEnabled();
    expect(screen.getByRole('img', { name: '貼り付けた画像の見本' })).toHaveAttribute(
      'src',
      'blob:b.jpg',
    );
  });

  it('送れないものは理由を出して見せない。待っている間は何も出さない', async () => {
    const finish = pendingUpload();
    await open(base);
    paste([pdf]);
    expect(screen.getByRole('alert')).toHaveTextContent('JPEG か PNG の画像を選んでください');
    drop([png]);
    paste([pdf]);
    expect(screen.queryByRole('alert')).toBeNull();
    await finish(received);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', { name: 'この画像を送る' })).toBeNull();
  });
});

describe('チャットをたたんでいるとき', () => {
  const collapse = async () => {
    await open(base);
    await userEvent.click(screen.getByRole('button', { name: 'チャットをたたむ' }));
    expect(screen.queryByRole('button', { name: 'チャットをたたむ' })).toBeNull();
  };
  const opened = () => screen.getByRole('button', { name: 'チャットをたたむ' });

  it('貼り付けると、チャットを開いて画像を見せる', async () => {
    await collapse();
    paste([png]);
    expect(opened()).toBeVisible();
    expect(sendButton()).toBeVisible();
  });

  it('送れないものを落とすと、チャットを開いて理由を見せる', async () => {
    await collapse();
    drop([png, jpeg]);
    expect(opened()).toBeVisible();
    expect(screen.getByRole('alert')).toBeVisible();
  });
});
