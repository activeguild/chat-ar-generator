import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { iconOf } from '../../../test/iconOf';
import { fetchDateMarks } from '../../lib/api/projects';
import { exampleConfig } from '../../lib/ar360/examples';
import { pageTexts, plainTexts } from '../../lib/publish/pageTexts';
import { PageTexts } from './PageTexts';

vi.mock('../../lib/api/projects', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  fetchDateMarks: vi.fn(),
}));
beforeEach(() => {
  vi.mocked(fetchDateMarks).mockReset().mockResolvedValue({ version: 1, marks: [] });
});

const base = exampleConfig('starHunt');
const draft = { ...base, title: '〇〇店の宝探し', description: '○月○日から' };
const MARK = '仮の文かもしれません';
const ADVICE = /仮の文が残っているかもしれません/;

describe('PageTexts', () => {
  it('閉じた欄に、文をまとまりごとの見出しと種類の名前つきで並べる', async () => {
    render(<PageTexts projectId="p1" version={1} open updating={false} config={base} />);
    const box = document.querySelector('details') as HTMLDetailsElement;
    expect(box).not.toHaveAttribute('open');
    const summary = screen.getByText('公開の前に、文を確かめる');
    expect(iconOf(summary)).toBe('list-checks');
    await userEvent.click(summary);
    expect(box).toHaveAttribute('open');
    const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(pageTexts(base).map((s) => s.heading));
    expect(headings.slice(0, 2)).toEqual(['ページ', '開始画面']);
    expect(screen.getByText('ページの名前').nextElementSibling).toHaveTextContent(base.title);
  });

  it('仮の文が無ければ、印も数も直し方も出さない', () => {
    render(<PageTexts projectId="p1" version={1} open updating={false} config={base} />);
    expect(screen.queryByText(MARK)).toBeNull();
    expect(screen.queryByText(/確かめる所/)).toBeNull();
    expect(screen.queryByText(ADVICE)).toBeNull();
  });

  it('仮の文に印を付け、見出しの横に数を、中に直し方を出す', () => {
    render(<PageTexts projectId="p1" version={1} open updating={false} config={draft} />);
    expect(screen.getByText('確かめる所 2')).toBeInTheDocument();
    expect(screen.getByText(ADVICE)).toBeInTheDocument();
    expect(screen.getAllByText(MARK)).toHaveLength(2);
    const marked = screen.getByText('ページの説明').parentElement as HTMLElement;
    expect(marked).toHaveClass('marked');
    expect(within(marked).getByText(MARK)).toBeInTheDocument();
  });

  it('書き出し直した設定に替わると、欄は開いたまま、並ぶ文と数が替わる', async () => {
    const { rerender } = render(
      <PageTexts projectId="p1" version={1} open updating={false} config={draft} />,
    );
    await userEvent.click(screen.getByText('公開の前に、文を確かめる'));
    rerender(
      <PageTexts
        projectId="p1"
        version={1}
        open
        updating={false}
        config={{ ...draft, title: '海の宝探し' }}
      />,
    );
    expect(document.querySelector('details')).toHaveAttribute('open');
    expect(screen.getByText('海の宝探し')).toBeInTheDocument();
    expect(screen.queryByText(/〇〇店/)).toBeNull();
    expect(screen.getByText('確かめる所 1')).toBeInTheDocument();
  });

  it('押すと、全部の文をコピーする', async () => {
    const user = userEvent.setup();
    const write = vi.spyOn(navigator.clipboard, 'writeText');
    render(<PageTexts projectId="p1" version={1} open updating={false} config={draft} />);
    await user.click(screen.getByText('公開の前に、文を確かめる'));
    const button = screen.getByRole('button', { name: '全部の文をコピー' });
    expect(iconOf(button)).toBe('copy');
    await user.click(button);
    expect(write).toHaveBeenCalledWith(plainTexts(pageTexts(draft)));
    expect(iconOf(await screen.findByRole('button', { name: 'コピーしました' }))).toBe('check');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('コピーできなければ、選んでコピーするよう伝える', async () => {
    const user = userEvent.setup();
    const cause = new Error('denied');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(cause);
    render(<PageTexts projectId="p1" version={1} open updating={false} config={base} />);
    await user.click(screen.getByText('公開の前に、文を確かめる'));
    await user.click(screen.getByRole('button', { name: '全部の文をコピー' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'コピーできませんでした。文を選んでコピーしてください',
    );
    expect(log).toHaveBeenCalledWith(cause);
  });

  it('返答を待つ間は、文が古いかもしれないと伝え、コピーさせない', () => {
    const { rerender } = render(
      <PageTexts projectId="p1" version={1} open updating config={draft} />,
    );
    const notice =
      'AR を書き換えている途中です。下の文は、書き換える前のものかもしれません。返答が届いてから確かめてください';
    expect(screen.getByText(notice)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '全部の文をコピー' })).toBeDisabled();
    expect(screen.getByText('ページの名前')).toBeInTheDocument();
    rerender(<PageTexts projectId="p1" version={1} open updating={false} config={draft} />);
    expect(screen.queryByText(notice)).toBeNull();
    expect(screen.getByRole('button', { name: '全部の文をコピー' })).toBeEnabled();
  });

  describe('おかしい日付（publish-date-check.md）', () => {
    const WEEKDAY = '2026年12月31日は木曜日です。日付か曜日が違っているかもしれません';
    const DATE_ADVICE = /過ぎた日時や、おかしい日付があるかもしれません/;
    const FAILED = /日付と曜日は確かめられませんでした/;
    const mark = { heading: 'ページ', index: 1, notes: [WEEKDAY] };
    const props = { projectId: 'p1', open: true, updating: false };

    it('サーバーが見つけた文に印を付け、仮の文と合わせて数える', async () => {
      vi.mocked(fetchDateMarks).mockResolvedValue({ version: 2, marks: [mark] });
      render(<PageTexts {...props} version={2} config={draft} />);
      // 仮の文が 2 つ。日付の印は、そのうちの 1 つに重なる
      const note = await screen.findByText(WEEKDAY);
      const marked = screen.getByText('ページの説明').parentElement as HTMLElement;
      expect(marked).toContainElement(note);
      expect(within(marked).getByText(MARK)).toBeInTheDocument();
      expect(screen.getByText('確かめる所 2')).toBeInTheDocument();
      expect(screen.getByText(ADVICE)).toBeInTheDocument();
      expect(screen.getByText(DATE_ADVICE)).toBeInTheDocument();
      expect(vi.mocked(fetchDateMarks).mock.calls[0]?.[0]).toBe('p1');
    });

    it('日付の印だけなら、日付の直し方だけを出す', async () => {
      vi.mocked(fetchDateMarks).mockResolvedValue({ version: 1, marks: [mark] });
      render(<PageTexts {...props} version={1} config={base} />);
      expect(await screen.findByText('確かめる所 1')).toBeInTheDocument();
      expect(screen.getByText(DATE_ADVICE)).toBeInTheDocument();
      expect(screen.queryByText(ADVICE)).toBeNull();
      expect(screen.queryByText(MARK)).toBeNull();
      expect(screen.getByText('ページの説明').parentElement).toHaveClass('marked');
      expect(screen.getByText('ページの名前').parentElement).not.toHaveClass('marked');
    });

    it('書き出し直したら確かめ直し、前の版の印を新しい文に付けない', async () => {
      vi.mocked(fetchDateMarks).mockResolvedValueOnce({ version: 1, marks: [mark] });
      const { rerender } = render(<PageTexts {...props} version={1} config={base} />);
      await screen.findByText(WEEKDAY);
      let answer: (value: { version: number; marks: [] }) => void = () => {};
      vi.mocked(fetchDateMarks).mockReturnValueOnce(
        new Promise((resolve) => {
          answer = resolve;
        }),
      );
      rerender(<PageTexts {...props} version={2} config={{ ...base, description: '別の文' }} />);
      expect(screen.queryByText(WEEKDAY)).toBeNull();
      expect(screen.queryByText(/確かめる所/)).toBeNull();
      expect(vi.mocked(fetchDateMarks)).toHaveBeenCalledTimes(2);
      expect(vi.mocked(fetchDateMarks).mock.calls[0]?.[1]?.aborted).toBe(true);
      await act(async () => answer({ version: 2, marks: [] }));
      expect(screen.queryByText(WEEKDAY)).toBeNull();
      expect(screen.queryByText(FAILED)).toBeNull();
    });

    it('確かめられなければ、そう伝えて文は出したままにし、開き直すと確かめ直す', async () => {
      const cause = new Error('boom');
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.mocked(fetchDateMarks).mockRejectedValueOnce(cause);
      render(<PageTexts {...props} version={1} config={draft} />);
      expect(await screen.findByRole('status')).toHaveTextContent(FAILED);
      expect(log).toHaveBeenCalledWith(cause);
      expect(screen.getAllByText(MARK)).toHaveLength(2);
      expect(screen.getByRole('button', { name: '全部の文をコピー' })).toBeEnabled();

      vi.mocked(fetchDateMarks).mockResolvedValueOnce({ version: 1, marks: [mark] });
      await userEvent.click(screen.getByText('公開の前に、文を確かめる'));
      expect(await screen.findByText(WEEKDAY)).toBeInTheDocument();
      expect(screen.queryByText(FAILED)).toBeNull();
    });

    it('ほかの画面で書き出し直されていたら、文が古いことを伝える（問題が無いようには見せない）', async () => {
      const OUTDATED = /ほかの画面で書き出し直された/;
      vi.mocked(fetchDateMarks).mockResolvedValue({ version: 2, marks: [mark] });
      const { rerender } = render(<PageTexts {...props} version={1} config={base} />);
      await userEvent.click(screen.getByText('公開の前に、文を確かめる'));
      expect(await screen.findByText(OUTDATED)).toBeVisible();
      // この画面で書き出し直している間は、版が先に新しくなる
      rerender(<PageTexts {...props} updating version={1} config={base} />);
      expect(screen.queryByText(OUTDATED)).toBeNull();
      rerender(<PageTexts {...props} version={2} config={base} />);
      expect(await screen.findByText('確かめる所 1')).toBeInTheDocument();
      expect(screen.queryByText(OUTDATED)).toBeNull();
    });

    it('横の欄を開くたびに確かめ直し、閉じている間は確かめない', async () => {
      const show = (open: boolean) => (
        <PageTexts {...props} open={open} version={1} config={base} />
      );
      const { rerender } = render(show(false));
      expect(vi.mocked(fetchDateMarks)).not.toHaveBeenCalled();
      rerender(show(true));
      await act(async () => {});
      expect(screen.queryByText(/確かめる所/)).toBeNull();
      rerender(show(false));
      // 開いたままにしている間に、日時が過ぎた
      vi.mocked(fetchDateMarks).mockResolvedValue({ version: 1, marks: [mark] });
      expect(vi.mocked(fetchDateMarks)).toHaveBeenCalledTimes(1);
      rerender(show(true));
      expect(await screen.findByText('確かめる所 1')).toBeInTheDocument();
      expect(vi.mocked(fetchDateMarks)).toHaveBeenCalledTimes(2);
    });

    it('閉じた（画面を離れた）後の返事と失敗は、何も変えず、記録もしない', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      let fail: (cause: Error) => void = () => {};
      let answer: (value: { version: number; marks: [] }) => void = () => {};
      vi.mocked(fetchDateMarks)
        .mockReturnValueOnce(
          new Promise((_, reject) => {
            fail = reject;
          }),
        )
        .mockReturnValueOnce(
          new Promise((resolve) => {
            answer = resolve;
          }),
        );
      const { unmount } = render(<PageTexts {...props} version={1} config={base} />);
      await userEvent.click(screen.getByText('公開の前に、文を確かめる'));
      await waitFor(() => expect(vi.mocked(fetchDateMarks)).toHaveBeenCalledTimes(2));
      // 確かめ直したので、先の問い合わせの失敗は出さない
      await act(async () => fail(new Error('aborted')));
      expect(screen.queryByText(FAILED)).toBeNull();
      unmount();
      await act(async () => answer({ version: 1, marks: [] }));
      expect(vi.mocked(fetchDateMarks).mock.calls[1]?.[1]?.aborted).toBe(true);
      expect(log).not.toHaveBeenCalled();
    });
  });
});
