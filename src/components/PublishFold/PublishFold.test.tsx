import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Printer } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';
import { iconOf } from '../../../test/iconOf';
import { PublishFold } from './PublishFold';

describe('PublishFold', () => {
  it('閉じた欄に、印と見出しを出し、中身を入れる', () => {
    render(
      <PublishFold icon={Printer} title="印刷用の QR コードを作る">
        <p>中身</p>
      </PublishFold>,
    );
    const summary = screen.getByText('印刷用の QR コードを作る');
    const box = summary.closest('details') as HTMLDetailsElement;

    expect(summary.tagName).toBe('SUMMARY');
    expect(iconOf(summary)).toBe('printer');
    expect(summary.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(box.open).toBe(false);
    expect(box).toContainElement(screen.getByText('中身'));
    expect(summary).toHaveTextContent(/^印刷用の QR コードを作る$/);
    expect(summary.querySelector('span')).toBeNull();
  });

  it('確かめてほしいことを、見出しの横に出す', () => {
    render(
      <PublishFold icon={Printer} title="文を確かめる" badge="確かめる所 2">
        <p>中身</p>
      </PublishFold>,
    );
    expect(screen.getByText('確かめる所 2')).toHaveClass('badge');
    expect(screen.getByText('文を確かめる')).toContainElement(screen.getByText('確かめる所 2'));
  });

  it('開くたびに知らせ、閉じたときは知らせない', async () => {
    const onOpen = vi.fn();
    const toggled = vi.fn();
    render(
      <PublishFold icon={Printer} title="文を確かめる" onOpen={onOpen}>
        <p>中身</p>
      </PublishFold>,
    );
    const summary = screen.getByText('文を確かめる');
    summary.closest('details')?.addEventListener('toggle', toggled);
    expect(onOpen).not.toHaveBeenCalled();
    await userEvent.click(summary);
    await waitFor(() => expect(toggled).toHaveBeenCalledTimes(1));
    expect(onOpen).toHaveBeenCalledTimes(1);
    await userEvent.click(summary);
    await waitFor(() => expect(toggled).toHaveBeenCalledTimes(2));
    expect(onOpen).toHaveBeenCalledTimes(1);
    await userEvent.click(summary);
    await waitFor(() => expect(onOpen).toHaveBeenCalledTimes(2));
  });
});
