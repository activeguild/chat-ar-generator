import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Eye, Move } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';
import { iconOf, looks } from '../../../test/iconOf';
import { SwitchGroup } from './SwitchGroup';

const options = [
  { value: 'a', label: '移動', Icon: Move, title: '移動（W）' },
  { value: 'b', label: '見る', Icon: Eye },
] as const;

describe('SwitchGroup', () => {
  it('いまの値だけ押された状態で、押すと値を渡す', async () => {
    const onChange = vi.fn();
    render(<SwitchGroup label="操作" options={options} value="a" onChange={onChange} />);
    const buttons = within(screen.getByRole('group', { name: '操作' })).getAllByRole('button');
    expect(buttons.map((b) => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([
      ['移動', 'true'],
      ['見る', 'false'],
    ]);
    expect(buttons.map((b) => iconOf(b))).toEqual(['move', 'eye']);
    await userEvent.click(buttons[1] as HTMLElement);
    expect(onChange).toHaveBeenCalledExactlyOnceWith('b');
  });

  it('アイコンだけのときは、名前を読み上げと吹き出しに出す。止めている間は押せない', () => {
    render(
      <SwitchGroup
        label="操作"
        options={options}
        value="a"
        onChange={() => {}}
        iconOnly
        disabled
      />,
    );
    const buttons = screen.getAllByRole('button');
    expect(buttons.map(looks)).toEqual([
      ['移動', '移動（W）', '', 'move'],
      ['見る', '見る', '', 'eye'],
    ]);
    for (const b of buttons) expect(b).toBeDisabled();
  });
});
