import { act, render, screen, waitForElementToBeRemoved, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createProject, fetchProjects } from '../../lib/api/projects';
import type { ProjectSummary, ProjectView } from '../../lib/projects/types';
import { ProjectList } from './ProjectList';

vi.mock('../../lib/api/projects', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createProject: vi.fn(),
  fetchProjects: vi.fn(),
}));
const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

// jsdom には scrollIntoView が無い
const scrollIntoView = vi.fn();

/** 書き出し前の AR を n 件（名前は AR 1 から） */
const many = (n: number): ProjectSummary[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `p${i + 1}`,
    title: `AR ${i + 1}`,
    updatedAt: '2026-12-04T03:00:00.000Z',
    arType: 'ar360',
    published: false,
    thumbnail: null,
  }));

beforeEach(() => {
  scrollIntoView.mockReset();
  Element.prototype.scrollIntoView = scrollIntoView;
  vi.mocked(fetchProjects).mockReset();
  vi.mocked(createProject).mockReset();
  push.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('ProjectList', () => {
  it('新しい順の一覧を、タイトル（未定なら無題）と更新日時で出す', async () => {
    vi.mocked(fetchProjects).mockResolvedValue([
      {
        id: 'b',
        title: '夜の森',
        updatedAt: '2026-12-04T03:00:00.000Z',
        arType: 'ar360',
        published: true,
        thumbnail: null,
      },
      {
        id: 'a',
        title: null,
        updatedAt: '2026-12-03T03:00:00.000Z',
        arType: null,
        published: false,
        thumbnail: null,
      },
    ]);
    render(<ProjectList />);
    expect(screen.getByText('読み込み中…')).toBeInTheDocument();
    // 後から届いた一覧で例の位置がずれ、違うものを押させないよう、一緒に出す
    expect(screen.queryByRole('region', { name: '例から始める' })).toBeNull();
    const items = await screen.findAllByRole('listitem');
    const titles = items.map((item) => within(item).getAllByRole('link')[0]);
    expect(titles.map((l) => [l?.textContent, l?.getAttribute('href')])).toEqual([
      ['夜の森', '/projects/b'],
      ['無題', '/projects/a'],
    ]);
    const time = items[0]?.querySelector('time') as HTMLElement;
    expect(time).toHaveAttribute('dateTime', '2026-12-04T03:00:00.000Z');
    // 日付と時刻（分まで）を出す。時差があっても日付は 3 日か 4 日
    expect(time.textContent).toMatch(/^2026\/12\/0[34] \d{1,2}:\d{2}$/);
    expect(screen.queryByText('読み込み中…')).toBeNull();
  });

  it('行ごとに AR の種類と書き出しの状態を出す（設定の無いものは種類を出さない）', async () => {
    vi.mocked(fetchProjects).mockResolvedValue([
      {
        id: 'c',
        title: '森',
        updatedAt: '2026-12-05T00:00:00.000Z',
        arType: 'ar360',
        published: true,
        thumbnail: null,
      },
      {
        id: 'b',
        title: 'ポスター',
        updatedAt: '2026-12-04T00:00:00.000Z',
        arType: 'imageTracking',
        published: true,
        thumbnail: null,
      },
      {
        id: 'a',
        title: null,
        updatedAt: '2026-12-03T00:00:00.000Z',
        arType: null,
        published: false,
        thumbnail: null,
      },
    ]);
    render(<ProjectList />);
    const [ar360, tracking, draft] = await screen.findAllByRole('listitem');
    const tags = (item: HTMLElement | undefined) =>
      Array.from((item as HTMLElement).querySelectorAll('.tag'), (t) => t.textContent);
    expect(tags(ar360)).toEqual(['360 度', '書き出し済み']);
    expect(tags(tracking)).toEqual(['画像トラッキング', '書き出し済み']);
    expect(tags(draft)).toEqual(['書き出し前']);
    expect(within(draft as HTMLElement).queryByText('360 度')).toBeNull();
    expect(within(draft as HTMLElement).queryByText('画像トラッキング')).toBeNull();
    expect(within(ar360 as HTMLElement).getByText('書き出し済み')).toHaveClass('published');
    expect(within(draft as HTMLElement).getByText('書き出し前')).not.toHaveClass('published');
  });

  it('書き出し済みの行だけに、AR ページを新しいタブで開くリンクを出す', async () => {
    vi.mocked(fetchProjects).mockResolvedValue([
      {
        id: 'c',
        title: '夜の森',
        updatedAt: '2026-12-05T00:00:00.000Z',
        arType: 'ar360',
        published: true,
        thumbnail: null,
      },
      {
        id: 'b',
        title: null,
        updatedAt: '2026-12-04T00:00:00.000Z',
        arType: 'ar360',
        published: true,
        thumbnail: null,
      },
      {
        id: 'a',
        title: null,
        updatedAt: '2026-12-03T00:00:00.000Z',
        arType: null,
        published: false,
        thumbnail: null,
      },
    ]);
    render(<ProjectList />);
    const open = await screen.findByRole('link', { name: '夜の森の AR ページを開く' });
    expect(open).toHaveAttribute('title', 'AR ページを開く');
    expect(open).toHaveTextContent('');
    expect(open).toHaveAttribute('href', '/ar/c/');
    expect(open).toHaveAttribute('target', '_blank');
    expect(open).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByRole('link', { name: '無題の AR ページを開く' })).toHaveAttribute(
      'href',
      '/ar/b/',
    );
    expect(screen.getAllByRole('link', { name: /AR ページを開く$/ })).toHaveLength(2);
    const draft = screen.getAllByRole('listitem')[2] as HTMLElement;
    expect(within(draft).getAllByRole('link')).toHaveLength(1);
  });

  it('行ごとに見本の画像を出し、押すとチャット画面へ移る。読み上げと Tab では名前のリンクだけにする', async () => {
    const row = { title: '海', updatedAt: '2026-12-05', arType: 'ar360', published: true } as const;
    vi.mocked(fetchProjects).mockResolvedValue([
      { ...row, id: 'a', thumbnail: '/scenes/beach-day.jpg' },
      { ...row, id: 'b', title: null, arType: null, published: false, thumbnail: null },
    ]);
    render(<ProjectList />);
    const [sea, draft] = (await screen.findAllByRole('listitem')) as [HTMLElement, HTMLElement];
    const link = sea.querySelector('a') as HTMLElement;
    expect(link).toHaveAttribute('href', '/projects/a');
    expect(link).toHaveAttribute('aria-hidden', 'true');
    expect(link).toHaveAttribute('tabindex', '-1');
    expect(link.querySelector('img')?.src).toContain(encodeURIComponent('/scenes/beach-day.jpg'));
    expect(within(sea).getAllByRole('link')[0]).toHaveTextContent('海');
    expect(draft.querySelector('img')).toBeNull();
    expect(draft.querySelector('a .thumbnail')).not.toBeNull();
  });

  describe('作りたいものを書いて始める', () => {
    const box = () => screen.getByRole('textbox', { name: '作りたいものを書いて始める' });
    const submit = () => screen.getByRole('button', { name: '作る' });

    it('いちばん上に出し、書いた文で作ってチャット画面へ移る', async () => {
      vi.mocked(fetchProjects).mockResolvedValue([]);
      vi.mocked(createProject).mockResolvedValue({ id: 'n1' } as ProjectView);
      render(<ProjectList />);
      const other = screen.getByRole('button', { name: '質問に答えながら作る' });
      await userEvent.type(box(), '夏祭り');
      await userEvent.click(submit());
      expect(vi.mocked(createProject).mock.calls).toEqual([[{ idea: '夏祭り' }]]);
      expect(push).toHaveBeenCalledWith('/projects/n1');
      expect(screen.getByRole('button', { name: '作成中…' })).toBeDisabled();
      expect(other).toHaveTextContent('質問に答えながら作る');
      expect(other).toBeDisabled();
    });

    it('再描画の前に続けて押しても 1 件だけ作り、作成中はどのボタンも押せない', async () => {
      vi.mocked(fetchProjects).mockResolvedValue([
        {
          id: 'c',
          title: '森',
          updatedAt: '2026-12-05',
          arType: 'ar360',
          published: true,
          thumbnail: null,
        },
      ]);
      vi.mocked(createProject).mockReturnValue(new Promise(() => {}));
      render(<ProjectList />);
      await screen.findByRole('button', { name: '森を元に新しい AR を作る' });
      await userEvent.type(box(), '夏祭り');
      const button = submit();
      act(() => {
        button.click();
        button.click();
        screen.getByRole('button', { name: '質問に答えながら作る' }).click();
      });
      expect(createProject).toHaveBeenCalledExactlyOnceWith({ idea: '夏祭り' });
      expect(screen.getAllByRole('button')).toHaveLength(12);
      for (const each of screen.getAllByRole('button')) expect(each).toBeDisabled();
    });

    it('作れなかったら理由を出し、書いた文を残してもう一度押せる', async () => {
      vi.mocked(fetchProjects).mockResolvedValue([]);
      vi.mocked(createProject).mockRejectedValue(new Error('作れませんでした'));
      render(<ProjectList />);
      await userEvent.type(box(), '夏祭り');
      await userEvent.click(submit());
      expect(await screen.findByRole('alert')).toHaveTextContent('作れませんでした');
      expect(box()).toHaveValue('夏祭り');
      expect(submit()).toBeEnabled();
      expect(push).not.toHaveBeenCalled();
    });
  });

  describe('これを元に作る', () => {
    const summaries = [
      {
        id: 'c',
        title: '夜の森',
        updatedAt: '2026-12-05T00:00:00.000Z',
        arType: 'ar360' as const,
        published: true,
        thumbnail: null,
      },
      {
        id: 'b',
        title: null,
        updatedAt: '2026-12-04T00:00:00.000Z',
        arType: null,
        published: true,
        thumbnail: null,
      },
      {
        id: 'a',
        title: null,
        updatedAt: '2026-12-03T00:00:00.000Z',
        arType: null,
        published: false,
        thumbnail: null,
      },
    ];
    beforeEach(() => {
      vi.mocked(fetchProjects).mockResolvedValue(summaries);
    });

    it('書き出し済みの行にだけ出す', async () => {
      render(<ProjectList />);
      const button = await screen.findByRole('button', { name: '夜の森を元に新しい AR を作る' });
      expect(button).toHaveAttribute('title', 'これを元に作る');
      expect(button).toHaveTextContent('');
      expect(screen.getByRole('button', { name: '無題を元に新しい AR を作る' })).toBeVisible();
      const draft = screen.getAllByRole('listitem')[2] as HTMLElement;
      expect(within(draft).queryByRole('button')).toBeNull();
    });

    it('押すと、その AR を元に 1 件だけ作ってチャット画面へ移る。作成中はどのボタンも押せない', async () => {
      let resolve!: (p: ProjectView) => void;
      vi.mocked(createProject).mockReturnValue(new Promise((r) => (resolve = r)));
      render(<ProjectList />);
      const button = await screen.findByRole('button', { name: '夜の森を元に新しい AR を作る' });
      act(() => {
        button.click();
        button.click();
        screen.getByRole('button', { name: '質問に答えながら作る' }).click();
      });
      expect(createProject).toHaveBeenCalledExactlyOnceWith({ copyFrom: 'c' });
      const [row] = screen.getAllByRole('listitem') as [HTMLElement];
      expect(within(row).getByText('作成中…')).toHaveClass('tag');
      expect(row.querySelector('time')).toBeNull();
      expect(screen.getAllByText('作成中…')).toHaveLength(1);
      for (const each of screen.getAllByRole('button')) expect(each).toBeDisabled();
      resolve({ id: 'new' } as ProjectView);
      await vi.waitFor(() => expect(push).toHaveBeenCalledWith('/projects/new'));
    });

    it('失敗したら、理由を見えるところに出して押せる状態に戻す', async () => {
      vi.mocked(createProject).mockRejectedValue(new Error('プロジェクトが見つかりません'));
      render(<ProjectList />);
      await userEvent.type(
        screen.getByRole('textbox', { name: '作りたいものを書いて始める' }),
        '夏祭り',
      );
      await userEvent.click(
        await screen.findByRole('button', { name: '夜の森を元に新しい AR を作る' }),
      );
      expect(await screen.findByRole('alert')).toHaveTextContent('プロジェクトが見つかりません');
      expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' });
      for (const each of screen.getAllByRole('button')) expect(each).toBeEnabled();
      expect(push).not.toHaveBeenCalled();
    });
  });

  it('0 件なら「つづきから」を出さない', async () => {
    vi.mocked(fetchProjects).mockResolvedValue([]);
    render(<ProjectList />);
    await waitForElementToBeRemoved(() => screen.queryByText('読み込み中…'));
    expect(screen.queryByRole('region', { name: 'つづきから' })).toBeNull();
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.queryByText(/プロジェクトはありません/)).toBeNull();
    expect(screen.getByRole('region', { name: '例から始める' })).toBeInTheDocument();
  });

  it('入力欄・つづきから・例から始める の順に並べる', async () => {
    vi.mocked(fetchProjects).mockResolvedValue(many(1));
    render(<ProjectList />);
    await screen.findByRole('list');
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      '作りたいものを書いて始める',
      'つづきから',
      '例から始める',
    ]);
    expect(
      within(screen.getByRole('region', { name: 'つづきから' })).getByRole('list'),
    ).toBeInTheDocument();
  });

  describe('すべて見る', () => {
    const names = () =>
      screen.getAllByRole('listitem').map((item) => within(item).getByRole('link').textContent);

    it('6 件までは全部を出し、ボタンは出さない', async () => {
      vi.mocked(fetchProjects).mockResolvedValue(many(6));
      render(<ProjectList />);
      await screen.findByRole('list');
      expect(names()).toEqual(['AR 1', 'AR 2', 'AR 3', 'AR 4', 'AR 5', 'AR 6']);
      expect(screen.queryByRole('button', { name: /すべて見る/ })).toBeNull();
    });

    it('7 件からは新しい 6 件とボタンを出し、押すたびに全部と 6 件を切り替える', async () => {
      vi.mocked(fetchProjects).mockResolvedValue(many(7));
      render(<ProjectList />);
      const more = await screen.findByRole('button', { name: 'すべて見る（7 件）' });
      expect(names()).toEqual(['AR 1', 'AR 2', 'AR 3', 'AR 4', 'AR 5', 'AR 6']);
      await userEvent.click(more);
      expect(names()).toEqual(['AR 1', 'AR 2', 'AR 3', 'AR 4', 'AR 5', 'AR 6', 'AR 7']);
      expect(more).toHaveTextContent('新しい 6 件だけ見る');
      await userEvent.click(more);
      expect(names()).toHaveLength(6);
      expect(more).toHaveTextContent('すべて見る（7 件）');
    });
  });

  it('一覧の失敗は文言を出す', async () => {
    vi.mocked(fetchProjects).mockRejectedValue(
      new Error('通信に失敗しました。もう一度お試しください'),
    );
    render(<ProjectList />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '通信に失敗しました。もう一度お試しください',
    );
    expect(screen.queryByRole('region', { name: 'つづきから' })).toBeNull();
    expect(screen.queryByText('読み込み中…')).toBeNull();
    expect(screen.getByRole('button', { name: '質問に答えながら作る' })).toBeEnabled();
    expect(screen.getByRole('button', { name: /夜空の星さがし/ })).toBeEnabled();
  });

  it('アンマウントによる中断は出さない', async () => {
    vi.mocked(fetchProjects).mockImplementation(
      (s) =>
        new Promise((_resolve, reject) =>
          s?.addEventListener('abort', () => reject(new Error('aborted'))),
        ),
    );
    const { unmount } = render(<ProjectList />);
    const signal = vi.mocked(fetchProjects).mock.calls[0]?.[0];
    expect(signal?.aborted).toBe(false);
    unmount();
    expect(signal?.aborted).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(console.error).not.toHaveBeenCalled();
  });

  it('新しい AR を作ってチャット画面へ移る。作成中は押せない', async () => {
    vi.mocked(fetchProjects).mockResolvedValue([]);
    let resolve!: (p: ProjectView) => void;
    vi.mocked(createProject).mockReturnValue(new Promise((r) => (resolve = r)));
    render(<ProjectList />);
    await userEvent.click(screen.getByRole('button', { name: '質問に答えながら作る' }));
    expect(createProject).toHaveBeenCalledExactlyOnceWith(undefined);
    expect(screen.getByRole('button', { name: '作成中…' })).toBeDisabled();
    resolve({ id: 'new' } as ProjectView);
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith('/projects/new'));
  });

  it('例を押すと、その例から作ってチャット画面へ移る。作成中はどのボタンも押せない', async () => {
    vi.mocked(fetchProjects).mockResolvedValue([]);
    let resolve!: (p: ProjectView) => void;
    vi.mocked(createProject).mockReturnValue(new Promise((r) => (resolve = r)));
    render(<ProjectList />);
    const example = await screen.findByRole('button', { name: /夜空の星さがし/ });
    act(() => {
      example.click();
      example.click();
      screen.getByRole('button', { name: '質問に答えながら作る' }).click();
    });
    expect(createProject).toHaveBeenCalledExactlyOnceWith({ example: 'starHunt' });
    expect(example).toHaveTextContent('夜空の星さがし作成中…');
    expect(screen.getAllByText('作成中…')).toHaveLength(1);
    for (const button of screen.getAllByRole('button')) expect(button).toBeDisabled();
    resolve({ id: 'new' } as ProjectView);
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith('/projects/new'));
  });

  it('例からの作成に失敗したら、理由を出してどのボタンも押せる状態に戻す', async () => {
    vi.mocked(fetchProjects).mockResolvedValue([]);
    vi.mocked(createProject).mockRejectedValue(new Error('作れませんでした'));
    render(<ProjectList />);
    await userEvent.type(
      screen.getByRole('textbox', { name: '作りたいものを書いて始める' }),
      '夏祭り',
    );
    await userEvent.click(await screen.findByRole('button', { name: /空飛ぶ水族館/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('作れませんでした');
    // 下のほうの例を押したときも、理由が見えるところまで動かす
    expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' });
    expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByRole('alert'));
    expect(screen.getAllByRole('button')).toHaveLength(11);
    for (const button of screen.getAllByRole('button')) expect(button).toBeEnabled();
  });

  it('再描画の前に 2 回押されても、作るのは 1 回だけ', async () => {
    vi.mocked(fetchProjects).mockResolvedValue([]);
    vi.mocked(createProject).mockReturnValue(new Promise(() => {}));
    render(<ProjectList />);
    const button = screen.getByRole('button', { name: '質問に答えながら作る' });
    act(() => {
      button.click();
      button.click();
    });
    expect(createProject).toHaveBeenCalledTimes(1);
  });

  it('作り直すときは前のエラーを消す', async () => {
    vi.mocked(fetchProjects).mockRejectedValue(new Error('一覧を読めませんでした'));
    vi.mocked(createProject).mockReturnValue(new Promise(() => {}));
    render(<ProjectList />);
    expect(await screen.findByRole('alert')).toHaveTextContent('一覧を読めませんでした');
    await userEvent.click(screen.getByRole('button', { name: '質問に答えながら作る' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('作成の失敗は文言を出して押せる状態に戻す', async () => {
    vi.mocked(fetchProjects).mockResolvedValue([]);
    vi.mocked(createProject).mockRejectedValue('boom');
    render(<ProjectList />);
    await userEvent.click(screen.getByRole('button', { name: '質問に答えながら作る' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '通信に失敗しました。もう一度お試しください',
    );
    expect(screen.getByRole('button', { name: '質問に答えながら作る' })).toBeEnabled();
    expect(push).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: '質問に答えながら作る' }));
    expect(createProject).toHaveBeenCalledTimes(2);
  });
});
