import { render } from '@testing-library/react';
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
    expect(img).toHaveAttribute('src', src);
    expect(img).toHaveAttribute('alt', '');
    expect(img).toHaveAttribute('data-expression', expression);
    expect(img.className).toBe('mascot');
  });

  it('呼び出し側のクラスを足せる', () => {
    const { container } = render(<Mascot expression="normal" className="extra" />);
    expect(container.querySelector('img')?.className).toBe('mascot extra');
  });
});
