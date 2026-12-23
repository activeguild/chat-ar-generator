import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ProjectThumbnail } from './ProjectThumbnail';

const image = (container: HTMLElement) => container.querySelector('img');

describe('ProjectThumbnail', () => {
  it('縮めた画像を、飾りとして、見える所に来てから読む', () => {
    const { container } = render(<ProjectThumbnail src="/ar/p1/image-1.png" arType="ar360" />);
    const url = new URL((image(container) as HTMLImageElement).src);
    expect(url.pathname).toBe('/_next/image');
    expect(url.searchParams.get('url')).toBe('/ar/p1/image-1.png');
    // 等倍の画面では 128、高精細の画面では 256 を読む
    expect(image(container)?.srcset).toMatch(/w=128&q=75 1x, .*w=256&q=75 2x$/);
    expect(image(container)).toHaveAttribute('alt', '');
    expect(image(container)).toHaveAttribute('loading', 'lazy');
  });

  it('360 度は枠いっぱい、かざす画像は全体を入れる', () => {
    const ar360 = render(<ProjectThumbnail src="/scenes/beach-day.jpg" arType="ar360" />);
    expect(image(ar360.container)).toHaveClass('thumbnail');
    expect(image(ar360.container)).not.toHaveClass('whole');
    const tracking = render(<ProjectThumbnail src="/ar/p1/image-1.png" arType="imageTracking" />);
    expect(image(tracking.container)).toHaveClass('thumbnail', 'whole');
  });

  it('画像が無い・読めないときは、同じ大きさの空きにする', () => {
    const none = render(<ProjectThumbnail src={null} arType={null} />);
    expect(image(none.container)).toBeNull();
    expect(none.container.querySelectorAll('.thumbnail')).toHaveLength(1);
    const broken = render(<ProjectThumbnail src="/ar/p1/image-1.png" arType="ar360" />);
    fireEvent.error(image(broken.container) as HTMLImageElement);
    expect(image(broken.container)).toBeNull();
    expect(broken.container.querySelectorAll('.thumbnail')).toHaveLength(1);
  });
});
