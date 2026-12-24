import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ImagePlace } from '../../lib/imageTracking/placement';
import { PlacePicker } from './PlacePicker';

const places: ImagePlace[] = [
  { name: '左上', x: -0.33, y: 0.5 },
  { name: '中央', x: 0, y: 0 },
];

describe('PlacePicker', () => {
  it('場所の名前のボタンを出し、いまの場所だけを選んだ見た目にする', () => {
    render(<PlacePicker places={places} at={{ x: 0, y: 0 }} onPick={vi.fn()} />);
    expect(screen.getByRole('group', { name: 'かざす画像のどこに置くか' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '左上に置く' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    const center = screen.getByRole('button', { name: '中央に置く' });
    expect(center).toHaveAttribute('aria-pressed', 'true');
    expect(center).toHaveAttribute('title', '中央');
  });

  it('押すと、その場所の X と Y を渡す', async () => {
    const onPick = vi.fn();
    render(<PlacePicker places={places} at={{ x: 0.1, y: 0 }} onPick={onPick} />);
    expect(screen.queryByRole('button', { pressed: true })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: '左上に置く' }));
    expect(onPick).toHaveBeenCalledExactlyOnceWith({ x: -0.33, y: 0.5 });
  });

  it('もう選ばれている場所を押しても、何も渡さない', async () => {
    const onPick = vi.fn();
    render(<PlacePicker places={places} at={{ x: 0.004, y: 0 }} onPick={onPick} />);
    await userEvent.click(screen.getByRole('button', { name: '中央に置く' }));
    expect(onPick).not.toHaveBeenCalled();
  });
});
