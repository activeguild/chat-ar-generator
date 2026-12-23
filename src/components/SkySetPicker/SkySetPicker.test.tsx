import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SKY } from '../../lib/ar360/editing';
import { applySkySet, SKY_SETS, type SkySet } from '../../lib/ar360/skySets';
import { SkySetPicker } from './SkySetPicker';

const sunset = SKY_SETS.find((s) => s.name === '夕焼け') as SkySet;
const LP_NOTE =
  'LP の背景が「360 度背景をぼかす」なので、LP の背景も変わります。文字が読めるかを確かめてください';

describe('SkySetPicker', () => {
  it('セットを、空と地面の見本つきで表の順に出し、何が変わるかを書く', () => {
    render(<SkySetPicker background={DEFAULT_SKY} blursIntoLp={false} onChange={vi.fn()} />);
    const list = screen.getByRole('list', { name: '空のセット' });
    expect(screen.getByText('空のセット')).toBeInTheDocument();
    expect(
      within(list)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(SKY_SETS.map((s) => s.name));
    const sample = screen
      .getByRole('button', { name: '夕焼け' })
      .querySelector('.sample') as HTMLElement;
    expect(sample).toHaveAttribute('aria-hidden', 'true');
    expect(sample.style.background).toBe(
      'linear-gradient(rgb(59, 63, 134), rgb(224, 105, 122) 40%, rgb(255, 179, 92) 72%, rgb(90, 59, 76) 72%)',
    );
    expect(
      screen.getByText(
        '空・山・地面の色と、星の数、太陽・月・虹がまとめて変わります。雲・海・街並みは、置いてあれば色だけ合わせます。物と周囲の演出の色は変わりません',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(LP_NOTE)).toBeNull();
  });

  it('LP に 360 度背景をぼかして敷いているときは、LP も変わることを書く', () => {
    render(<SkySetPicker background={DEFAULT_SKY} blursIntoLp onChange={vi.fn()} />);
    expect(screen.getByText(LP_NOTE)).toBeInTheDocument();
  });

  it('押すと、そのセットにした背景を渡す', async () => {
    const onChange = vi.fn();
    render(<SkySetPicker background={DEFAULT_SKY} blursIntoLp={false} onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: '夕焼け' }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith(applySkySet(DEFAULT_SKY, sunset));
  });

  it('どのセットも、押した後はそのセットだけが選んだ見た目になる', () => {
    const { rerender } = render(
      <SkySetPicker background={DEFAULT_SKY} blursIntoLp={false} onChange={vi.fn()} />,
    );
    for (const set of SKY_SETS) {
      rerender(
        <SkySetPicker
          background={applySkySet(DEFAULT_SKY, set)}
          blursIntoLp={false}
          onChange={vi.fn()}
        />,
      );
      expect(screen.getAllByRole('button', { pressed: true }).map((b) => b.textContent)).toEqual([
        set.name,
      ]);
    }
  });

  it('いまのセットだけを、選んだ見た目にする', () => {
    const { rerender } = render(
      <SkySetPicker
        background={{ ...DEFAULT_SKY, ground: '#010101' }}
        blursIntoLp={false}
        onChange={vi.fn()}
      />,
    );
    expect(screen.queryByRole('button', { pressed: true })).toBeNull();
    rerender(
      <SkySetPicker
        background={applySkySet(DEFAULT_SKY, sunset)}
        blursIntoLp={false}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getAllByRole('button', { pressed: true })).toEqual([
      screen.getByRole('button', { name: '夕焼け' }),
    ]);
  });
});
