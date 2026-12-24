import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { iconOf } from '../../../test/iconOf';
import { exampleConfig } from '../../lib/ar360/examples';
import { pageTexts, plainTexts } from '../../lib/publish/pageTexts';
import { PageTexts } from './PageTexts';

const base = exampleConfig('starHunt');
const draft = { ...base, title: '〇〇店の宝探し', description: '○月○日から' };
const MARK = '仮の文かもしれません';
const ADVICE = /仮の文が残っているかもしれません/;

describe('PageTexts', () => {
  it('閉じた欄に、文をまとまりごとの見出しと種類の名前つきで並べる', async () => {
    render(<PageTexts state="settled" config={base} />);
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
    render(<PageTexts state="settled" config={base} />);
    expect(screen.queryByText(MARK)).toBeNull();
    expect(screen.queryByText(/確かめる所/)).toBeNull();
    expect(screen.queryByText(ADVICE)).toBeNull();
  });

  it('仮の文に印を付け、見出しの横に数を、中に直し方を出す', () => {
    render(<PageTexts state="settled" config={draft} />);
    expect(screen.getByText('確かめる所 2')).toBeInTheDocument();
    expect(screen.getByText(ADVICE)).toBeInTheDocument();
    expect(screen.getAllByText(MARK)).toHaveLength(2);
    const marked = screen.getByText('ページの説明').parentElement as HTMLElement;
    expect(marked).toHaveClass('marked');
    expect(within(marked).getByText(MARK)).toBeInTheDocument();
  });

  it('書き出し直した設定に替わると、欄は開いたまま、並ぶ文と数が替わる', async () => {
    const { rerender } = render(<PageTexts state="settled" config={draft} />);
    await userEvent.click(screen.getByText('公開の前に、文を確かめる'));
    rerender(<PageTexts state="settled" config={{ ...draft, title: '海の宝探し' }} />);
    expect(document.querySelector('details')).toHaveAttribute('open');
    expect(screen.getByText('海の宝探し')).toBeInTheDocument();
    expect(screen.queryByText(/〇〇店/)).toBeNull();
    expect(screen.getByText('確かめる所 1')).toBeInTheDocument();
  });

  it('押すと、全部の文をコピーする', async () => {
    const user = userEvent.setup();
    const write = vi.spyOn(navigator.clipboard, 'writeText');
    render(<PageTexts state="settled" config={draft} />);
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
    render(<PageTexts state="settled" config={base} />);
    await user.click(screen.getByText('公開の前に、文を確かめる'));
    await user.click(screen.getByRole('button', { name: '全部の文をコピー' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'コピーできませんでした。文を選んでコピーしてください',
    );
    expect(log).toHaveBeenCalledWith(cause);
  });

  it('返答を待つ間は、文が古いかもしれないと伝え、コピーさせない', () => {
    const { rerender } = render(<PageTexts state="waiting" config={draft} />);
    const notice =
      'AR を書き換えている途中です。下の文は、書き換える前のものかもしれません。返答が届いてから確かめてください';
    expect(screen.getByText(notice)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '全部の文をコピー' })).toBeDisabled();
    expect(screen.getByText('ページの名前')).toBeInTheDocument();
    rerender(<PageTexts state="settled" config={draft} />);
    expect(screen.queryByText(notice)).toBeNull();
    expect(screen.getByRole('button', { name: '全部の文をコピー' })).toBeEnabled();
  });

  it('返答が途中で止まった後は、AR ページと見比べるよう伝え、コピーはできる', () => {
    render(<PageTexts state="interrupted" config={draft} />);
    expect(
      screen.getByText(
        '前の返答が途中で止まったので、下の文が AR ページと違うかもしれません。プレビューと見比べてください',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '全部の文をコピー' })).toBeEnabled();
  });
});
