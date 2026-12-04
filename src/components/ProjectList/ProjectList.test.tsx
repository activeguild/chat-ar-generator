import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createProject, fetchProjects } from '../../lib/api/projects';
import type { ProjectView } from '../../lib/projects/types';
import { ProjectList } from './ProjectList';

vi.mock('../../lib/api/projects', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createProject: vi.fn(),
  fetchProjects: vi.fn(),
}));
const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

beforeEach(() => {
  vi.mocked(fetchProjects).mockReset();
  vi.mocked(createProject).mockReset();
  push.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('ProjectList', () => {
  it('新しい順の一覧を、タイトル（未定なら無題）と更新日時で出す', async () => {
    vi.mocked(fetchProjects).mockResolvedValue([
      { id: 'b', title: '夜の森', updatedAt: '2026-12-04T03:00:00.000Z' },
      { id: 'a', title: null, updatedAt: '2026-12-03T03:00:00.000Z' },
    ]);
    render(<ProjectList />);
    expect(screen.getByText('読み込み中…')).toBeInTheDocument();
    const links = await screen.findAllByRole('link');
    expect(links.map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['夜の森', '/projects/b'],
      ['無題', '/projects/a'],
    ]);
    const time = links[0]?.nextSibling as HTMLElement;
    expect(time).toHaveAttribute('dateTime', '2026-12-04T03:00:00.000Z');
    expect(time.textContent).toContain('2026');
    expect(screen.queryByText('読み込み中…')).toBeNull();
  });

  it('0 件なら案内を出す', async () => {
    vi.mocked(fetchProjects).mockResolvedValue([]);
    render(<ProjectList />);
    expect(await screen.findByText('まだプロジェクトはありません')).toBeInTheDocument();
  });

  it('一覧の失敗は文言を出す', async () => {
    vi.mocked(fetchProjects).mockRejectedValue(
      new Error('通信に失敗しました。もう一度お試しください'),
    );
    render(<ProjectList />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '通信に失敗しました。もう一度お試しください',
    );
  });

  it('アンマウントによる中断は出さない', async () => {
    vi.mocked(fetchProjects).mockImplementation(
      (s) =>
        new Promise((_resolve, reject) =>
          s?.addEventListener('abort', () => reject(new Error('aborted'))),
        ),
    );
    const { unmount } = render(<ProjectList />);
    unmount();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(console.error).not.toHaveBeenCalled();
  });

  it('新しい AR を作ってチャット画面へ移る。作成中は押せない', async () => {
    vi.mocked(fetchProjects).mockResolvedValue([]);
    let resolve!: (p: ProjectView) => void;
    vi.mocked(createProject).mockReturnValue(new Promise((r) => (resolve = r)));
    render(<ProjectList />);
    await userEvent.click(screen.getByRole('button', { name: '新しい AR を作る' }));
    expect(screen.getByRole('button', { name: '作成中…' })).toBeDisabled();
    resolve({ id: 'new' } as ProjectView);
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith('/projects/new'));
  });

  it('作成の失敗は文言を出して押せる状態に戻す', async () => {
    vi.mocked(fetchProjects).mockResolvedValue([]);
    vi.mocked(createProject).mockRejectedValue('boom');
    render(<ProjectList />);
    await userEvent.click(screen.getByRole('button', { name: '新しい AR を作る' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '通信に失敗しました。もう一度お試しください',
    );
    expect(screen.getByRole('button', { name: '新しい AR を作る' })).toBeEnabled();
    expect(push).not.toHaveBeenCalled();
  });
});
