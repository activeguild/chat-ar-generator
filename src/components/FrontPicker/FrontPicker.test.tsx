import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { FrontPicker } from './FrontPicker';

const slider = () => screen.getByRole('slider', { name: '正面にする向き' });
const strip = (container: HTMLElement) =>
  container.querySelector<HTMLElement>('[style*="background-image"]')?.style;

function Harness({ onChange }: { onChange: (turn: number) => void }) {
  const [turn, setTurn] = useState(0);
  return (
    <>
      <FrontPicker
        image="/a.jpg"
        turn={turn}
        onChange={(next) => {
          onChange(next);
          setTurn(next);
        }}
      />
      <button type="button" onClick={() => setTurn(0)}>
        元に戻す
      </button>
    </>
  );
}

describe('FrontPicker（background-front.md の R3）', () => {
  it('いまの向きを、つまみ・言葉・見本のずれで示す', () => {
    const { container } = render(
      <FrontPicker image="/ar/p1/image-1.jpg" turn={90} onChange={vi.fn()} />,
    );
    expect(slider()).toHaveValue('90');
    expect(slider()).toHaveAttribute('aria-valuetext', '画像の中央から右へ 90 度');
    for (const [name, value] of [
      ['min', '-180'],
      ['max', '180'],
      ['step', '1'],
    ] as const) {
      expect(slider()).toHaveAttribute(name, value);
    }
    expect(screen.getByText('画像の中央から右へ 90 度')).toBeInTheDocument();
    expect(strip(container)?.backgroundImage).toBe('url("/ar/p1/image-1.jpg")');
    expect(strip(container)?.transform).toBe('translateX(-12.5%)');
  });

  it('動かす間は見本だけを動かし、離したときに 1 回だけ知らせる', () => {
    const onChange = vi.fn();
    const { container } = render(<Harness onChange={onChange} />);
    fireEvent.input(slider(), { target: { value: '-60' } });
    fireEvent.input(slider(), { target: { value: '-90' } });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText('画像の中央から左へ 90 度')).toBeInTheDocument();
    expect(strip(container)?.transform).toBe('translateX(-37.5%)');
    fireEvent(slider(), new Event('change', { bubbles: true }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith(-90);
    expect(slider()).toHaveValue('-90');
    // 外から変わった向き（元に戻すなど）に合わせる
    fireEvent.click(screen.getByRole('button', { name: '元に戻す' }));
    expect(slider()).toHaveValue('0');
    expect(screen.getByText('画像の中央')).toBeInTheDocument();
  });

  // 動かす前と同じ値で離す・Esc で取り消すと、ブラウザは change を出さない
  it('元の値に戻して離した後も、外から変わった向きに合わせる', () => {
    const props = { image: '/a.jpg', onChange: vi.fn() };
    const { rerender } = render(<FrontPicker {...props} turn={30} />);
    fireEvent.input(slider(), { target: { value: '90' } });
    fireEvent.input(slider(), { target: { value: '30' } });
    rerender(<FrontPicker {...props} turn={0} />);
    expect(slider()).toHaveValue('0');
    expect(screen.getByText('画像の中央')).toBeInTheDocument();
  });

  it('動かしたまま離した合図が来なくても、別の画像・向きになったら、そちらを出す', () => {
    const onChange = vi.fn();
    const { rerender } = render(<FrontPicker image="/a.jpg" turn={30} onChange={onChange} />);
    fireEvent.input(slider(), { target: { value: '90' } });
    rerender(<FrontPicker image="/b.jpg" turn={30} onChange={onChange} />);
    expect(slider()).toHaveValue('30');
    fireEvent.input(slider(), { target: { value: '60' } });
    rerender(<FrontPicker image="/b.jpg" turn={0} onChange={onChange} />);
    expect(slider()).toHaveValue('0');
    expect(onChange).not.toHaveBeenCalled();
  });
});
