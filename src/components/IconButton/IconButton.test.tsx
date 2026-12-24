import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Trash2 } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';
import { IconButton } from './IconButton';

describe('IconButton', () => {
  it('文字を出さず、名前を読み上げと重ねたときの吹き出しに出す', () => {
    render(<IconButton icon={Trash2} label="色 2 を消す" />);

    const button = screen.getByRole('button', { name: '色 2 を消す' });
    expect(button).toHaveAttribute('type', 'button');
    expect(button).toHaveAttribute('title', '色 2 を消す');
    expect(button).toHaveTextContent('');
    expect(button.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(button.className).toBe('button plain');
  });

  it('枠の無い見た目（ghost）を選べる', () => {
    render(<IconButton icon={Trash2} label="設定" variant="ghost" />);
    expect(screen.getByRole('button', { name: '設定' }).className).toBe('button ghost');
  });

  it('variant / type / className / title の指定がそのまま反映される', () => {
    render(
      <IconButton
        icon={Trash2}
        label="送信"
        title="送信（Enter）"
        variant="primary"
        type="submit"
        className="extra"
      />,
    );

    const button = screen.getByRole('button', { name: '送信' });
    expect(button).toHaveAttribute('type', 'submit');
    expect(button).toHaveAttribute('title', '送信（Enter）');
    expect(button.className).toBe('button primary extra');
  });

  it('クリックで onClick が呼ばれ、disabled では呼ばれない', async () => {
    const onClick = vi.fn();
    const { rerender } = render(<IconButton icon={Trash2} label="消す" onClick={onClick} />);
    await userEvent.click(screen.getByRole('button', { name: '消す' }));
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(<IconButton icon={Trash2} label="消す" onClick={onClick} disabled />);
    await userEvent.click(screen.getByRole('button', { name: '消す' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
