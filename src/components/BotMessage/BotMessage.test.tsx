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

    const row = container.firstElementChild;
    expect(row).toHaveClass('row');
    const icon = row?.firstElementChild;
    expect(icon?.tagName).toBe('SPAN');
    expect(icon?.className).toBe('avatar normal');
    expect(icon).toHaveAttribute('aria-hidden', 'true');
    expect(icon).toBeEmptyDOMElement();
    expect(icon?.nextElementSibling).toHaveClass('content');
    expect(icon?.nextElementSibling).toContainElement(screen.getByText('こんにちは'));
    // 画像が読めないときに、ブラウザが壊れた画像のマークを描かないよう <img> を使わない
    expect(container.querySelector('img')).toBeNull();
  });

  it('考え中の表情を指定すると、考え中のアイコンを出す', () => {
    const { container } = render(
      <BotMessage mood="thinking">
        <p>考えています…</p>
      </BotMessage>,
    );

    expect(container.firstElementChild?.firstElementChild?.className).toBe('avatar thinking');
  });
});
