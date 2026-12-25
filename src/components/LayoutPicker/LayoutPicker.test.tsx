import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { LAYOUT_TYPES } from '../../lib/ar360/config';
import { FoldProvider } from '../FoldGroup/FoldGroup';
import { LayoutPicker } from './LayoutPicker';

const NOTE =
  '青い人が体験する人、うすい青の向きが最初に見える正面です。物の数や色は例です。選ぶと、1 つずつ決めた場所は、並べ方に合わせて変わります';

const onChange = vi.fn();

function Harness({ start = 'ring' }: { start?: 'ring' | 'manual' }) {
  const [layout, setLayout] = useState<Parameters<typeof LayoutPicker>[0]['value']>(start);
  return (
    <FoldProvider>
      <LayoutPicker
        value={layout}
        onChange={(next, separate) => {
          onChange(next, separate);
          setLayout(next);
        }}
      />
    </FoldProvider>
  );
}

const image = (button: HTMLElement) => button.querySelector('img')?.getAttribute('src');
const samples = () => within(screen.getByRole('list', { name: '並べ方の見本' }));
const openSamples = () => userEvent.click(screen.getByRole('button', { name: '見本から選ぶ' }));

describe('LayoutPicker（editor-layout-picker.md）', () => {
  it('閉じている間は、選択欄と、いまの並べ方の絵の付いたボタンだけを出す（R1）', async () => {
    render(<Harness />);
    expect(screen.getByLabelText('並べ方')).toHaveValue('ring');
    const toggle = screen.getByRole('button', { name: '見本から選ぶ', expanded: false });
    expect(image(toggle)).toBe('/layouts/ring.jpg');
    expect(screen.queryByRole('list')).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText('並べ方'), 'らせん');
    expect(onChange).toHaveBeenCalledExactlyOnceWith('spiral', undefined);
    expect(image(toggle)).toBe('/layouts/spiral.jpg');
  });

  it('「個別に指定」では、絵の代わりに同じ大きさの印を出し、どの見本も選ばれていない（R1・R2）', async () => {
    render(<Harness start="manual" />);
    const toggle = screen.getByRole('button', { name: '見本から選ぶ' });
    expect(image(toggle)).toBeUndefined();
    expect(toggle.firstElementChild).toHaveClass('current');
    expect(toggle.firstElementChild).toHaveAttribute('aria-hidden', 'true');
    await openSamples();
    expect(samples().queryByRole('button', { pressed: true })).toBeNull();
    expect(screen.getByText(NOTE)).toBeInTheDocument();
  });

  it('開くと、「個別に指定」を除く見本を選択欄と同じ順に並べ、絵の見方と、決めた場所が変わることを書く（R2・R5）', async () => {
    render(<Harness />);
    await openSamples();
    const buttons = samples().getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual([
      'ぐるり一周',
      '正面に弧',
      '正面に集める',
      'ばらばら',
      'らせん',
    ]);
    expect(buttons.map(image)).toEqual(
      ['ring', 'arc', 'front', 'scatter', 'spiral'].map((type) => `/layouts/${type}.jpg`),
    );
    expect(samples().getByRole('button', { pressed: true })).toHaveTextContent('ぐるり一周');
    expect(screen.getByText(NOTE)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '見本を閉じる', expanded: true }));
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('並べ方の型を過不足なく選べる（足し忘れた型の設定では、いまの並べ方の絵を出せずに画面が落ちる）', () => {
    render(<Harness />);
    const values = within(screen.getByLabelText('並べ方'))
      .getAllByRole('option')
      .map((option) => (option as HTMLOptionElement).value);
    expect(values.sort()).toEqual([...LAYOUT_TYPES].sort());
  });

  it('見本を押すごとに別の 1 回分として知らせ、いまの並べ方を押しても何も知らせない（R3・R4・R7）', async () => {
    render(<Harness />);
    await openSamples();
    await userEvent.click(samples().getByRole('button', { name: '正面に弧' }));
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard('{Enter}');
    await userEvent.tab();
    await userEvent.tab();
    await userEvent.keyboard(' ');
    expect(onChange.mock.calls).toEqual([
      ['arc', true],
      ['front', true],
      ['spiral', true],
    ]);
    expect(samples().getByRole('button', { name: 'らせん' })).toHaveFocus();
    expect(screen.getByLabelText('並べ方')).toHaveValue('spiral');
  });
});
