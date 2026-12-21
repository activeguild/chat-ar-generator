import { render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { stubMatchMedia } from '../../test/matchMedia';
import { useWideScreen, WIDE_QUERY } from './useWideScreen';

function Probe() {
  return <p>{useWideScreen() ? 'wide' : 'narrow'}</p>;
}

describe('useWideScreen', () => {
  it('768px 以上かを返し、幅が変わると描き直す。外したら聞くのをやめる', () => {
    expect(WIDE_QUERY).toBe('(min-width: 768px)');
    const media = stubMatchMedia(true);
    const { unmount } = render(<Probe />);
    expect(screen.getByText('wide')).toBeInTheDocument();
    expect(media.matchMedia).toHaveBeenCalledWith('(min-width: 768px)');
    media.set(false);
    expect(screen.getByText('narrow')).toBeInTheDocument();
    media.set(true);
    expect(screen.getByText('wide')).toBeInTheDocument();
    expect(media.listeners.size).toBe(1);
    unmount();
    expect(media.listeners.size).toBe(0);
  });

  it('matchMedia が無ければ幅で絞らない。サーバーでの描画も広い扱い', () => {
    // jsdom は新しい版から matchMedia を持つので、無い環境を明示して作る
    vi.stubGlobal('matchMedia', undefined);
    const { unmount } = render(<Probe />);
    expect(screen.getByText('wide')).toBeInTheDocument();
    unmount();
    stubMatchMedia(false);
    expect(renderToString(<Probe />)).toContain('wide');
  });
});
