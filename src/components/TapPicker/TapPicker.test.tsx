import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { FoldProvider } from '../FoldGroup/FoldGroup';
import { TapPicker } from './TapPicker';

const OPTIONS = [
  { value: 'none', label: '出さない' },
  { value: 'confetti', label: '紙吹雪' },
  { value: 'hearts', label: 'ハート' },
] as const;

const onChange = vi.fn();

function Harness({ kind = 'burst' }: { kind?: 'burst' | 'fall' }) {
  const [tap, setTap] = useState<(typeof OPTIONS)[number]['value']>('none');
  return (
    <FoldProvider>
      <TapPicker
        label="押したときの演出"
        kind={kind}
        value={tap}
        options={OPTIONS}
        onChange={(next, separate) => {
          onChange(next, separate);
          setTap(next);
        }}
      />
    </FoldProvider>
  );
}

const toggle = (expanded = false) =>
  screen.getByRole('button', { name: expanded ? '見本を閉じる' : '見本から選ぶ', expanded });
const samples = () => within(screen.getByRole('list', { name: '押したときの演出の見本' }));
/** 見本の中の粒の種類と、弾けるか降るか */
const art = (button: HTMLElement) => {
  const pieces = [...button.querySelectorAll('[data-piece]')];
  return [
    new Set(pieces.map((p) => p.getAttribute('data-piece'))).values().next().value ?? null,
    button.querySelector('.tapBurst') ? 'burst' : button.querySelector('.tapFall') && 'fall',
  ];
};

describe('TapPicker（editor-tap-picker.md）', () => {
  it('閉じている間は、選択欄と、いまの演出をくり返す印の付いたボタンだけを出す（R1）', async () => {
    render(<Harness />);
    expect(screen.getByLabelText('押したときの演出')).toHaveValue('none');
    expect(art(toggle())).toEqual([null, 'burst']);
    expect(screen.queryByRole('list')).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText('押したときの演出'), 'ハート');
    expect(onChange).toHaveBeenCalledExactlyOnceWith('hearts', undefined);
    expect(art(toggle())).toEqual(['hearts', 'burst']);
  });

  it('360 度では、弾ける見本と名前を選択欄と同じ順に並べ、色が例であることを書く（R2・R5）', async () => {
    render(<Harness />);
    await userEvent.click(toggle());
    const buttons = samples().getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['出さない', '紙吹雪', 'ハート']);
    expect(buttons.map(art)).toEqual([
      [null, 'burst'],
      ['confetti', 'burst'],
      ['hearts', 'burst'],
    ]);
    expect(samples().getByRole('button', { pressed: true })).toHaveTextContent('出さない');
    expect(
      screen.getByText(
        '見本の色と粒の量は例です。桜の花びらはいつも桜色、ほかの粒は置いた物の色から決まります',
      ),
    ).toBeInTheDocument();
    await userEvent.click(toggle(true));
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('画像トラッキングでは、上から降る見本にし、タップの色も変わることを書く（R2・R5）', async () => {
    render(<Harness kind="fall" />);
    expect(art(toggle())).toEqual([null, 'fall']);
    await userEvent.click(toggle());
    expect(samples().getAllByRole('button').map(art)).toEqual([
      [null, 'fall'],
      ['confetti', 'fall'],
      ['hearts', 'fall'],
    ]);
    expect(
      screen.getByText(
        '見本の色と粒の量は例です。別の演出を選ぶと、下のタップの色も、その演出に合う色に変わります',
      ),
    ).toBeInTheDocument();
  });

  it('見本を押すごとに別の 1 回分として知らせ、いまの演出を押しても何も知らせない（R3・R4・R8）', async () => {
    render(<Harness />);
    await userEvent.click(toggle());
    await userEvent.click(samples().getByRole('button', { name: '紙吹雪' }));
    await userEvent.keyboard('{Enter}');
    await userEvent.tab();
    await userEvent.keyboard(' ');
    expect(onChange.mock.calls).toEqual([
      ['confetti', true],
      ['hearts', true],
    ]);
    expect(samples().getByRole('button', { name: 'ハート' })).toHaveFocus();
    expect(screen.getByLabelText('押したときの演出')).toHaveValue('hearts');
  });
});
