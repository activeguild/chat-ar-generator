import { createEvent, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { OBJECT_SHAPES } from '../../lib/ar360/config';
import { FoldProvider } from '../FoldGroup/FoldGroup';
import { SHAPE_NAMES } from '../SceneHierarchy/SceneHierarchy';
import { ShapePicker } from './ShapePicker';

const onChange = vi.fn();

function Harness() {
  const [shape, setShape] = useState<(typeof OBJECT_SHAPES)[number]>('cone');
  return (
    <FoldProvider>
      <ShapePicker
        value={shape}
        onChange={(next, separate) => {
          onChange(next, separate);
          setShape(next);
        }}
      />
    </FoldProvider>
  );
}

const image = (button: HTMLElement) => button.querySelector('img')?.getAttribute('src');
const samples = () => within(screen.getByRole('list', { name: '形の見本' }));
const openSamples = () => userEvent.click(screen.getByRole('button', { name: '見本から選ぶ' }));

describe('ShapePicker（editor-shape-picker.md）', () => {
  it('閉じている間は、選択欄と、いまの形の絵の付いたボタンだけを出す（R1）', async () => {
    render(<Harness />);
    expect(screen.getByLabelText('形')).toHaveValue('cone');
    const toggle = screen.getByRole('button', { name: '見本から選ぶ', expanded: false });
    expect(image(toggle)).toBe('/shapes/cone.jpg');
    expect(screen.queryByRole('list')).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText('形'), '星');
    expect(onChange).toHaveBeenCalledExactlyOnceWith('star', undefined);
    expect(image(toggle)).toBe('/shapes/star.jpg');
  });

  it('開くと、置ける形の見本を選択欄と同じ順に並べ、いまの形を示す。もう一度押すと閉じる（R2）', async () => {
    render(<Harness />);
    await openSamples();
    const buttons = samples().getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(
      within(screen.getByLabelText('形'))
        .getAllByRole('option')
        .map((o) => o.textContent),
    );
    expect(buttons.map((b) => b.textContent)).toEqual(OBJECT_SHAPES.map((s) => SHAPE_NAMES[s]));
    expect(buttons.map(image)).toEqual(OBJECT_SHAPES.map((s) => `/shapes/${s}.jpg`));
    expect(
      samples()
        .getAllByRole('button', { pressed: true })
        .map((b) => b.textContent),
    ).toEqual(['円すい']);
    expect(
      screen.getByText('見本の色は例です。いまの色のまま、形だけが変わります'),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '見本を閉じる', expanded: true }));
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('見本を押すごとに、別の 1 回分として知らせ、開いたまま・フォーカスも残す（R3・R4・R6）', async () => {
    render(<Harness />);
    await openSamples();
    await userEvent.click(samples().getByRole('button', { name: '宝箱' }));
    await userEvent.click(samples().getByRole('button', { name: '星' }));
    expect(onChange.mock.calls).toEqual([
      ['treasureChest', true],
      ['star', true],
    ]);
    expect(samples().getByRole('button', { pressed: true })).toHaveTextContent('星');
    expect(samples().getByRole('button', { name: '星' })).toHaveFocus();
    expect(screen.getByLabelText('形')).toHaveValue('star');
  });

  it('いまの形の見本を押しても、何も知らせない（R4）', async () => {
    render(<Harness />);
    await openSamples();
    await userEvent.click(samples().getByRole('button', { name: '円すい' }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('Enter を押し続けても、開閉をくり返さない', () => {
    render(<Harness />);
    const toggle = screen.getByRole('button', { name: '見本から選ぶ' });
    const press = (init: KeyboardEventInit) => {
      const event = createEvent.keyDown(toggle, init);
      fireEvent(toggle, event);
      return event.defaultPrevented;
    };
    expect(press({ key: 'Enter' })).toBe(false);
    expect(press({ key: 'Enter', repeat: true })).toBe(true);
    expect(press({ key: 'Tab', repeat: true })).toBe(false);
  });
});
