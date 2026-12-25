import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { FoldProvider } from '../FoldGroup/FoldGroup';
import { MotionPicker } from './MotionPicker';

const NOTE = '印の形と動きの幅は例です。置いた物の動きだけが変わります';

const OPTIONS = [
  { value: 'float', label: 'ふわふわ浮く' },
  { value: 'bounce', label: '弾む' },
  { value: 'still', label: '揺れない' },
] as const;

const onChange = vi.fn();

function Harness() {
  const [motion, setMotion] = useState<(typeof OPTIONS)[number]['value']>('float');
  return (
    <FoldProvider>
      <MotionPicker
        label="揺れ方"
        value={motion}
        options={OPTIONS}
        onChange={(next, separate) => {
          onChange(next, separate);
          setMotion(next);
        }}
      />
    </FoldProvider>
  );
}

const mark = (button: HTMLElement) =>
  button.querySelector('[data-motion]')?.getAttribute('data-motion');
const samples = () => within(screen.getByRole('list', { name: '揺れ方の見本' }));

describe('MotionPicker（editor-motion-picker.md）', () => {
  it('閉じている間は、選択欄と、いまの揺れ方で動く印の付いたボタンだけを出す（R1）', async () => {
    render(<Harness />);
    expect(screen.getByLabelText('揺れ方')).toHaveValue('float');
    const toggle = screen.getByRole('button', { name: '見本から選ぶ', expanded: false });
    expect(mark(toggle)).toBe('float');
    expect(screen.queryByRole('list')).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText('揺れ方'), '弾む');
    expect(onChange).toHaveBeenCalledExactlyOnceWith('bounce', undefined);
    expect(mark(toggle)).toBe('bounce');
  });

  it('開くと、動く印と名前を選択欄と同じ順に並べ、例であることを書く（R2・R5）', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: '見本から選ぶ' }));
    const buttons = samples().getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['ふわふわ浮く', '弾む', '揺れない']);
    expect(buttons.map(mark)).toEqual(['float', 'bounce', 'still']);
    expect(samples().getByRole('button', { pressed: true })).toHaveTextContent('ふわふわ浮く');
    expect(screen.getByText(NOTE)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '見本を閉じる', expanded: true }));
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('見本を押すごとに別の 1 回分として知らせ、いまの揺れ方を押しても何も知らせない（R3・R4・R7）', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: '見本から選ぶ' }));
    await userEvent.click(samples().getByRole('button', { name: '弾む' }));
    await userEvent.keyboard('{Enter}');
    await userEvent.tab();
    await userEvent.keyboard(' ');
    expect(onChange.mock.calls).toEqual([
      ['bounce', true],
      ['still', true],
    ]);
    expect(samples().getByRole('button', { name: '揺れない' })).toHaveFocus();
    expect(screen.getByLabelText('揺れ方')).toHaveValue('still');
  });
});
