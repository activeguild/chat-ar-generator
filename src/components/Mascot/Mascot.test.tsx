import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Mascot } from './Mascot';

describe('Mascot', () => {
  it.each([
    ['normal', '/mascot/normal.png'],
    ['thinking', '/mascot/thinking.png'],
    ['wink', '/mascot/wink.png'],
  ] as const)('表情 %s の画像を、読み上げない装飾として出す', (expression, src) => {
    const { container } = render(<Mascot expression={expression} />);
    const img = container.querySelector('img') as HTMLImageElement;
    // next/image は読み込みの失敗を拾うために src を付け直すので、絶対 URL になる
    expect(new URL(img.src).pathname).toBe(src);
    expect(img).toHaveAttribute('alt', '');
    expect(img).toHaveAttribute('loading', 'eager');
    expect(img).toHaveAttribute('data-expression', expression);
    expect(img.className).toBe('mascot');
  });

  it('呼び出し側のクラスを足せる', () => {
    const { container } = render(<Mascot expression="normal" className="extra" />);
    expect(container.querySelector('img')?.className).toBe('mascot extra');
  });

  it('画像を読めなかったら、壊れた画像を出さずに同じ大きさの空きに置き換える', () => {
    const { container } = render(<Mascot expression="thinking" className="extra" />);
    fireEvent.error(container.querySelector('img') as HTMLImageElement);
    expect(container.querySelector('img')).toBeNull();
    const placeholder = container.firstElementChild as HTMLElement;
    expect(placeholder.tagName).toBe('SPAN');
    expect(placeholder.className).toBe('mascot extra');
    expect(placeholder).toHaveAttribute('aria-hidden', 'true');
    expect(placeholder).toHaveAttribute('data-expression', 'thinking');
  });

  it('表情が変わったら、読めなかった印を引き継がずに新しい画像を読む', () => {
    const { container, rerender } = render(<Mascot expression="normal" />);
    fireEvent.error(container.querySelector('img') as HTMLImageElement);
    rerender(<Mascot expression="wink" />);
    expect(new URL((container.querySelector('img') as HTMLImageElement).src).pathname).toBe(
      '/mascot/wink.png',
    );
  });
});
