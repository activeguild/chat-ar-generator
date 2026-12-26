import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import type { ArConfig } from '../../lib/ar/config';
import { applyPalette, PALETTES, type Palette } from '../../lib/ar360/palettes';
import { PalettePicker } from './PalettePicker';

const sea = PALETTES[3] as Palette;

describe('PalettePicker', () => {
  it('配色を名前と色の見本つきのボタンで出し、何が変わるかを書く', () => {
    render(<PalettePicker config={editConfig} onChange={vi.fn()} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(PALETTES.map((p) => p.name));
    const swatches = (buttons[3] as HTMLElement).querySelectorAll('.swatch');
    expect([...swatches].map((s) => (s as HTMLElement).style.background)).toEqual([
      'rgb(11, 111, 184)',
      'rgb(56, 182, 216)',
      'rgb(155, 227, 232)',
      'rgb(244, 241, 222)',
      'rgb(255, 138, 107)',
    ]);
    expect(
      screen.getByText(
        '置いた物すべての色が、一覧の順に変わります。押したときの演出の色も、物に合わせて変わります（桜の花びらは桜色のまま）。背景・花火・周囲の演出・LP の色は変わりません。1 つずつの色は、物を選んで直せます',
      ),
    ).toBeInTheDocument();
  });

  it('押すと、その配色を割り当てた設定を渡す', async () => {
    const onChange = vi.fn<(config: ArConfig) => void>();
    render(<PalettePicker config={editConfig} onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: '海' }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith(applyPalette(editConfig, sea));
  });

  it('いま使っている配色だけを、選んだ見た目にする', () => {
    const { rerender } = render(<PalettePicker config={editConfig} onChange={vi.fn()} />);
    const list = screen.getByRole('list');
    expect(within(list).queryByRole('button', { pressed: true })).toBeNull();
    rerender(<PalettePicker config={applyPalette(editConfig, sea)} onChange={vi.fn()} />);
    expect(within(list).getAllByRole('button', { pressed: true })).toEqual([
      screen.getByRole('button', { name: '海' }),
    ]);
  });

  it('画像トラッキングでは、3D の形とタップの演出が変わると書き、押すとその設定を渡す', async () => {
    const onChange = vi.fn<(config: ArConfig) => void>();
    const tap = { type: 'confetti' as const, colors: ['#AAAAAA'] };
    const config = { ...itConfig, features: { ...itConfig.features, tap } };
    const { rerender } = render(<PalettePicker config={config} onChange={onChange} />);
    expect(
      screen.getByText(
        '3D の形の色が、部品の一覧の順に変わります。タップの演出の色も一緒に変わります。文字・カード・リンクのボタン・花火・周囲の演出・LP の色は変わりません。1 つずつの色は、部品や「機能」を選んで直せます',
      ),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '海' }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith(applyPalette(config, sea));
    rerender(<PalettePicker config={applyPalette(config, sea)} onChange={onChange} />);
    expect(screen.getAllByRole('button', { pressed: true })).toEqual([
      screen.getByRole('button', { name: '海' }),
    ]);
  });

  it('画像トラッキングで色を変えられるものが無ければ、ボタンの代わりに案内を出す', () => {
    const parts = itConfig.parts.filter((p) => p.type !== 'shape');
    const features = { ...itConfig.features, tap: { type: 'none' as const } };
    render(<PalettePicker config={{ ...itConfig, parts, features }} onChange={vi.fn()} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(
      screen.getByText(
        '3D の形を足すか、「機能」でタップの演出を選ぶと、ここで色をまとめて変えられます',
      ),
    ).toBeInTheDocument();
  });
});
