import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { FoldProvider } from '../FoldGroup/FoldGroup';
import { EntrancePicker } from './EntrancePicker';

const NOTE = '印の形と動く高さは例です。登場のしかただけが変わります';

const OPTIONS = [
  { value: 'pop', label: 'ふくらむ' },
  { value: 'drop', label: '降ってくる' },
  { value: 'none', label: '動きなし' },
] as const;

const onChange = vi.fn();

function Harness({ kind = 'entrance' }: { kind?: 'entrance' | 'appear' }) {
  const [entrance, setEntrance] = useState<(typeof OPTIONS)[number]['value']>('pop');
  return (
    <FoldProvider>
      <EntrancePicker
        label="登場のしかた"
        kind={kind}
        value={entrance}
        options={OPTIONS}
        onChange={(next, separate) => {
          onChange(next, separate);
          setEntrance(next);
        }}
      />
    </FoldProvider>
  );
}

const mark = (button: HTMLElement) =>
  button.querySelector('[data-entrance]')?.getAttribute('data-entrance');
const samples = () => within(screen.getByRole('list', { name: '登場のしかたの見本' }));

describe('EntrancePicker（editor-entrance-picker.md）', () => {
  it('閉じている間は、選択欄と、いまの登場のしかたで動く印の付いたボタンだけを出す（R1）', async () => {
    render(<Harness />);
    expect(screen.getByLabelText('登場のしかた')).toHaveValue('pop');
    const toggle = screen.getByRole('button', { name: '見本から選ぶ', expanded: false });
    expect(mark(toggle)).toBe('entrance-pop');
    expect(screen.queryByRole('list')).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText('登場のしかた'), '降ってくる');
    expect(onChange).toHaveBeenCalledExactlyOnceWith('drop', undefined);
    expect(mark(toggle)).toBe('entrance-drop');
  });

  it('開くと、動く印と名前を選択欄と同じ順に並べ、例であることを書く（R2・R5）', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: '見本から選ぶ' }));
    const buttons = samples().getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['ふくらむ', '降ってくる', '動きなし']);
    expect(buttons.map(mark)).toEqual(['entrance-pop', 'entrance-drop', 'entrance-none']);
    expect(samples().getByRole('button', { pressed: true })).toHaveTextContent('ふくらむ');
    expect(screen.getByText(NOTE)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '見本を閉じる', expanded: true }));
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('見本を押すごとに別の 1 回分として知らせ、いまの登場のしかたを押しても何も知らせない（R3・R4・R8）', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: '見本から選ぶ' }));
    await userEvent.click(samples().getByRole('button', { name: '降ってくる' }));
    await userEvent.keyboard('{Enter}');
    await userEvent.tab();
    await userEvent.keyboard(' ');
    expect(onChange.mock.calls).toEqual([
      ['drop', true],
      ['none', true],
    ]);
    expect(samples().getByRole('button', { name: '動きなし' })).toHaveFocus();
    expect(screen.getByLabelText('登場のしかた')).toHaveValue('none');
  });

  it('画像トラッキングでは、画像トラッキングの登場の見本にする（R2）', async () => {
    render(<Harness kind="appear" />);
    await userEvent.click(screen.getByRole('button', { name: '見本から選ぶ' }));
    expect(samples().getAllByRole('button').map(mark)).toEqual([
      'appear-pop',
      'appear-drop',
      'appear-none',
    ]);
  });
});
