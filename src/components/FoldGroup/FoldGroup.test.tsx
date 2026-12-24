import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { iconOf } from '../../../test/iconOf';
import { FoldGroup, FoldProvider } from './FoldGroup';

const head = (name = '位置') => screen.getByRole('button', { name });

describe('FoldGroup', () => {
  afterEach(() => vi.restoreAllMocks());

  it('初めは見出しだけ。押すと中が出て、もう一度押すと閉じる', async () => {
    render(
      <FoldProvider>
        <FoldGroup title="位置">中</FoldGroup>
        <FoldGroup title="向き">別の中</FoldGroup>
      </FoldProvider>,
    );
    expect(screen.getByRole('group', { name: '位置' })).toBeInTheDocument();
    expect(head()).toHaveAttribute('aria-expanded', 'false');
    expect(iconOf(head())).toBe('chevron-down');
    expect(screen.queryByText('中')).toBeNull();
    await userEvent.click(head());
    expect(head()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('中')).toBeInTheDocument();
    expect(head('向き')).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(head());
    expect(screen.queryByText('中')).toBeNull();
  });

  it('いったん消えて出直しても、開いたまま', async () => {
    const page = (shown: boolean) => (
      <FoldProvider>{shown && <FoldGroup title="位置">中</FoldGroup>}</FoldProvider>
    );
    const { rerender } = render(page(true));
    await userEvent.click(head());
    rerender(page(false));
    rerender(page(true));
    expect(screen.getByText('中')).toBeInTheDocument();
  });

  it('中に誤りがある間は開き、押しても閉じない。直した後も開いたままで、閉じられる', async () => {
    const page = (invalid: boolean) => (
      <FoldProvider>
        <FoldGroup title="位置" invalid={invalid}>
          中
        </FoldGroup>
      </FoldProvider>
    );
    const { rerender } = render(page(false));
    expect(head()).not.toHaveAttribute('aria-disabled');
    rerender(page(true));
    expect(screen.getByText('中')).toBeInTheDocument();
    expect(head()).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(head());
    expect(screen.getByText('中')).toBeInTheDocument();
    rerender(page(false));
    expect(screen.getByText('中')).toBeInTheDocument();
    await userEvent.click(head());
    expect(screen.queryByText('中')).toBeNull();
  });

  it('キーを押し続けても、開け閉めをくり返さない', () => {
    render(
      <FoldProvider>
        <FoldGroup title="位置">中</FoldGroup>
      </FoldProvider>,
    );
    expect(fireEvent.keyDown(head(), { key: 'Enter' })).toBe(true);
    expect(fireEvent.keyDown(head(), { key: 'Enter', repeat: true })).toBe(false);
    // 欄を順に移る・一覧を送るキーは、押し続けても止めない
    for (const key of ['Tab', 'ArrowDown', 'PageDown']) {
      expect(fireEvent.keyDown(head(), { key, repeat: true })).toBe(true);
    }
  });

  it('FoldProvider の外では使えない', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<FoldGroup title="位置">中</FoldGroup>)).toThrow(
      'FoldGroup は FoldProvider の中で使ってください',
    );
  });
});
