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
    .map((b) => b.textContent)
    .filter((text) => text !== '');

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

  it('案のボタンを 4 つまで出し、見出しと使い方の文は出さない', () => {
    render(<NextRequests requests={requests(6)} onPick={vi.fn()} />);
    const region = screen.getByRole('region', { name: '次に頼めること' });
    expect(region).toHaveTextContent(/^案1案2案3案4$/);
    expect(shownLabels()).toEqual(['案1', '案2', '案3', '案4']);
  });

  it('見出しを渡すと、名前と「閉じる」を案の上に出す（chat-point-object.md の R1・R5）', async () => {
    const onClose = vi.fn();
    render(
      <NextRequests
        requests={requests(6)}
        onPick={vi.fn()}
        heading={{ title: '「りんご」を直す', onClose }}
      />,
    );
    expect(screen.getByRole('region', { name: '「りんご」を直す' })).toHaveTextContent(
      /^「りんご」を直す案1案2案3案4$/,
    );
    const close = screen.getByRole('button', { name: '閉じる' });
    expect(iconOf(close)).toBe('x');
    await userEvent.click(close);
    expect(onClose).toHaveBeenCalledTimes(1);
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
