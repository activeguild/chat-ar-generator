import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { iconOf, looks } from '../../../test/iconOf';
import { NextRequests } from './NextRequests';

const requests = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ label: `案${i + 1}`, text: `文${i + 1}` }));

const shownLabels = () =>
  within(screen.getByRole('list'))
    .getAllByRole('button')
    .map((b) => b.textContent);

describe('NextRequests', () => {
  it('「ほかの案」はアイコンだけで、案は文字のまま出す', () => {
    render(<NextRequests requests={requests(6)} onPick={vi.fn()} />);
    expect(looks(screen.getByRole('button', { name: 'ほかの案' }))).toEqual([
      'ほかの案',
      'ほかの案',
      '',
      'refresh-cw',
    ]);
    expect(iconOf(screen.getByRole('button', { name: '案1' }))).toBeNull();
  });

  it('見出しと使い方、案のボタンを 4 つまで出す', () => {
    render(<NextRequests requests={requests(6)} onPick={vi.fn()} />);
    const region = screen.getByRole('region', { name: '次に頼めること' });
    expect(within(region).getByRole('heading', { level: 2 })).toHaveTextContent('次に頼めること');
    expect(
      within(region).getByText('押すと、メッセージの欄に文が入ります。直してから送れます。'),
    ).toBeInTheDocument();
    expect(shownLabels()).toEqual(['案1', '案2', '案3', '案4']);
  });

  it('押した案の文を渡す', async () => {
    const onPick = vi.fn();
    render(<NextRequests requests={requests(3)} onPick={onPick} />);
    await userEvent.click(screen.getByRole('button', { name: '案2' }));
    expect(onPick).toHaveBeenCalledExactlyOnceWith('文2');
  });

  it('「ほかの案」で次の 4 つに替わり、最後まで見たら最初に戻る', async () => {
    render(<NextRequests requests={requests(6)} onPick={vi.fn()} />);
    const more = screen.getByRole('button', { name: 'ほかの案' });
    await userEvent.click(more);
    expect(shownLabels()).toEqual(['案5', '案6']);
    await userEvent.click(more);
    expect(shownLabels()).toEqual(['案1', '案2', '案3', '案4']);
  });

  it('案が 4 つなら「ほかの案」を出さず、5 つなら出す', () => {
    const { rerender } = render(<NextRequests requests={requests(4)} onPick={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'ほかの案' })).toBeNull();
    rerender(<NextRequests requests={requests(5)} onPick={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'ほかの案' })).toBeInTheDocument();
  });

  it('次の 4 つを見ている間に案が減っても、空にしない', async () => {
    const { rerender } = render(<NextRequests requests={requests(6)} onPick={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'ほかの案' }));
    rerender(<NextRequests requests={requests(3)} onPick={vi.fn()} />);
    expect(shownLabels()).toEqual(['案1', '案2', '案3']);
  });
});
