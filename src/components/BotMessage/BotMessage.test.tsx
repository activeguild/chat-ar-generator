import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BotMessage } from './BotMessage';

describe('BotMessage', () => {
  it('既定では通常の表情のアイコンを、発言の左に装飾として出す', () => {
    const { container } = render(
      <BotMessage>
        <p>こんにちは</p>
      </BotMessage>,
    );

    const icon = container.querySelector('img');
    expect(icon).toHaveAttribute('src', '/character/normal.png');
    expect(icon).toHaveAttribute('alt', '');
    expect(icon).toHaveAttribute('width', '32');
    expect(icon).toHaveAttribute('height', '32');
    expect(icon).toHaveClass('avatar');
    expect(container.firstElementChild).toHaveClass('row');
    expect(icon?.nextElementSibling).toHaveClass('content');
    expect(icon?.nextElementSibling).toContainElement(screen.getByText('こんにちは'));
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('考え中の表情を指定すると、考え中のアイコンを出す', () => {
    const { container } = render(
      <BotMessage mood="thinking">
        <p>考えています…</p>
      </BotMessage>,
    );

    expect(container.querySelector('img')).toHaveAttribute('src', '/character/thinking.png');
  });
});
