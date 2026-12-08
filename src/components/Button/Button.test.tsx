import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button } from './Button';

describe('Button', () => {
  it('既定では primary の button として描画される', () => {
    render(<Button>保存</Button>);

    const button = screen.getByRole('button', { name: '保存' });
    expect(button).toHaveAttribute('type', 'button');
    expect(button.className).toBe('button primary');
  });

  it('variant / type / className の指定がそのまま反映される', () => {
    render(
      <Button variant="secondary" type="submit" className="extra">
        送信
      </Button>,
    );

    const button = screen.getByRole('button', { name: '送信' });
    expect(button).toHaveAttribute('type', 'submit');
    expect(button.className).toBe('button secondary extra');
  });

  it('variant に ghost を渡すと ghost のクラスが付く', () => {
    render(<Button variant="ghost">閉じる</Button>);

    expect(screen.getByRole('button', { name: '閉じる' }).className).toBe('button ghost');
  });

  it('クリックで onClick が呼ばれ、disabled では呼ばれない', async () => {
    const onClick = vi.fn();
    const { rerender } = render(<Button onClick={onClick}>実行</Button>);

    await userEvent.click(screen.getByRole('button', { name: '実行' }));
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(
      <Button onClick={onClick} disabled>
        実行
      </Button>,
    );
    await userEvent.click(screen.getByRole('button', { name: '実行' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('icon を渡すと、文字の前に装飾のアイコンが付く', () => {
    render(<Button icon="send">送信</Button>);

    const button = screen.getByRole('button', { name: '送信' });
    expect(button.className).toBe('button primary');
    const svg = button.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(button.firstElementChild).toBe(svg);
    expect(button).toHaveTextContent('送信');
  });

  it('icon だけ（子なし）のときは iconOnly のクラスが付き、aria-label と title が名前になる', () => {
    render(<Button icon="image" variant="secondary" aria-label="画像を添付" title="画像を添付" />);

    const button = screen.getByRole('button', { name: '画像を添付' });
    expect(button.className).toBe('button secondary iconOnly');
    expect(button).toHaveAttribute('title', '画像を添付');
    expect(button.querySelector('svg')).not.toBeNull();
  });

  it('icon も子も無いときは iconOnly にならない', () => {
    render(<Button aria-label="空" />);

    expect(screen.getByRole('button', { name: '空' }).className).toBe('button primary');
  });

  it('icon を渡さなければ svg は出ない', () => {
    render(<Button>保存</Button>);

    expect(screen.getByRole('button', { name: '保存' }).querySelector('svg')).toBeNull();
  });
});
