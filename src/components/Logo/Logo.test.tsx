import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Logo } from './Logo';

describe('Logo', () => {
  it('ロゴの画像を、何のページかが分かる代わりの文つきで出す', () => {
    render(<Logo />);
    const logo = screen.getByRole('img', { name: 'Chat de AR チャットで AR を作る' });
    expect(decodeURIComponent((logo as HTMLImageElement).src)).toContain('/logo.png');
    expect(logo).toHaveAttribute('width', '460');
    expect(screen.queryByText('Chat de AR チャットで AR を作る')).toBeNull();
  });

  it('画像が読めなければ、代わりの文を文字で出す', () => {
    render(<Logo />);
    fireEvent.error(screen.getByRole('img'));
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByText('Chat de AR チャットで AR を作る')).toHaveClass('text', {
      exact: true,
    });
  });
});
