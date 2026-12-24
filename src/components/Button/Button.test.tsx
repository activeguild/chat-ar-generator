import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button, ButtonLink } from './Button';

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

  it('枠線のボタンにできる', () => {
    render(<Button variant="outline">下書き</Button>);
    expect(screen.getByRole('button', { name: '下書き' }).className).toBe('button outline');
  });

  it('淡い青のボタンにできる', () => {
    render(<Button variant="soft">足す</Button>);
    expect(screen.getByRole('button', { name: '足す' }).className).toBe('button soft');
  });

  it('小さい枠線のボタンにできる', () => {
    render(<Button variant="compact">戻す</Button>);
    expect(screen.getByRole('button', { name: '戻す' }).className).toBe('button compact');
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
});

describe('ButtonLink', () => {
  it('ボタンと同じ見た目のリンクとして描画される', () => {
    render(
      <ButtonLink variant="compact" className="extra" href="/qr.png" download="qr.png">
        PNG で保存
      </ButtonLink>,
    );

    const link = screen.getByRole('link', { name: 'PNG で保存' });
    expect(link).toHaveAttribute('href', '/qr.png');
    expect(link).toHaveAttribute('download', 'qr.png');
    expect(link.className).toBe('button compact extra');
  });

  it('既定では primary の見た目になる', () => {
    render(<ButtonLink href="/a">開く</ButtonLink>);
    expect(screen.getByRole('link', { name: '開く' }).className).toBe('button primary');
  });
});
