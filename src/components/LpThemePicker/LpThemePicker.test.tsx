import { render as renderBare, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import {
  applyLpTheme,
  LP_BASIC_THEMES,
  LP_SEASON_THEMES,
  LP_THEMES,
  type LpTheme,
} from '../../lib/ar360/lpThemes';
import { FoldProvider } from '../FoldGroup/FoldGroup';
import { LpThemePicker } from './LpThemePicker';

const render = (ui: ReactNode) => renderBare(ui, { wrapper: FoldProvider });
const seasons = () => screen.getByRole('button', { name: '季節・行事のセット' });
const sunflower = LP_THEMES.find((t) => t.name === 'ひまわり') as LpTheme;
const sakura = LP_THEMES.find((t) => t.name === 'さくら') as LpTheme;
const japanese = LP_THEMES.find((t) => t.name === '和') as LpTheme;

describe('LpThemePicker', () => {
  it('セットを、その背景・文字の色・書体とボタンの見本つきで出し、何が変わるかを書く', () => {
    render(<LpThemePicker config={editConfig} onChange={vi.fn()} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual([
      ...LP_BASIC_THEMES.map((t) => t.name),
      '季節・行事のセット',
    ]);
    const button = screen.getByRole('button', { name: '和' });
    expect(button.style.background).toBe('rgb(247, 242, 231)');
    expect(button.style.color).toBe('rgb(42, 42, 42)');
    expect(button).toHaveClass('font-mincho');
    const sample = button.querySelector('.sample') as HTMLElement;
    expect(sample.style.background).toBe('rgb(179, 49, 45)');
    expect(sample).toHaveClass('square');
    expect(sample).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('button', { name: '夜空' }).style.background).toBe(
      'linear-gradient(rgb(11, 16, 48), rgb(42, 47, 107))',
    );
    expect(
      screen.getByText(
        '背景・文字・ボタンの色と、書体・ボタンの角がまとめて変わります。画像などの背景も、セットの色に置き換わります。撮った写真の文字の帯・ポスター・配るカード・シール・卓上 POP・SNS の画像の色は、ボタンの色と同じになります',
      ),
    ).toBeInTheDocument();
  });

  it('画像トラッキングでは、無い写真の帯のことを書かない', () => {
    render(<LpThemePicker config={itConfig} onChange={vi.fn()} />);
    expect(
      screen.getByText(
        '背景・文字・ボタンの色と、書体・ボタンの角がまとめて変わります。画像などの背景も、セットの色に置き換わります。ポスター・配るカード・シール・卓上 POP・SNS の画像の色は、ボタンの色と同じになります',
      ),
    ).toBeInTheDocument();
  });

  it.each([
    ['none', '撮った写真の文字の帯・ポスター'],
    ['color', '撮った写真の枠・ポスター'],
    ['gold', '色に置き換わります。ポスター'],
  ] as const)(
    '写真の枠が %s なら、ボタンの色になる物を「%s」から並べる（photo-frame.md）',
    (photoFrame, shown) => {
      const config = { ...editConfig, ui: { ...editConfig.ui, photo: 'top' as const, photoFrame } };
      render(<LpThemePicker config={config} onChange={vi.fn()} />);
      expect(screen.getByText(/の色は、ボタンの色と同じになります$/)).toHaveTextContent(shown);
    },
  );

  it('押すと、そのセットにした設定を渡す', async () => {
    const onChange = vi.fn();
    render(<LpThemePicker config={editConfig} onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: '和' }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith(applyLpTheme(editConfig, japanese));
  });

  it('いま使っているセットだけを、選んだ見た目にする', () => {
    const { rerender } = render(<LpThemePicker config={editConfig} onChange={vi.fn()} />);
    expect(screen.queryByRole('button', { pressed: true })).toBeNull();
    rerender(<LpThemePicker config={applyLpTheme(editConfig, japanese)} onChange={vi.fn()} />);
    expect(screen.getAllByRole('button', { pressed: true })).toEqual([
      screen.getByRole('button', { name: '和' }),
    ]);
  });

  it('季節・行事のセットは閉じておき、開くと 1 年の順に並んで、押すとそのセットになる', async () => {
    const onChange = vi.fn();
    render(<LpThemePicker config={editConfig} onChange={onChange} />);
    expect(seasons()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'ひまわり' })).toBeNull();
    await userEvent.click(seasons());
    const list = screen.getByRole('group', { name: '季節・行事のセット' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(LP_SEASON_THEMES.map((t) => t.name));
    await userEvent.click(within(list).getByRole('button', { name: 'ひまわり' }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith(applyLpTheme(editConfig, sunflower));
  });

  it('いまの LP が季節・行事のセットなら開いて見せ、閉じることもでき、ほかのセットにしても閉じない', async () => {
    const { rerender } = render(
      <LpThemePicker config={applyLpTheme(editConfig, sunflower)} onChange={vi.fn()} />,
    );
    expect(screen.getByRole('button', { pressed: true })).toHaveTextContent('ひまわり');
    rerender(<LpThemePicker config={applyLpTheme(editConfig, japanese)} onChange={vi.fn()} />);
    expect(screen.getByRole('button', { pressed: true })).toHaveTextContent('和');
    expect(seasons()).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(seasons());
    expect(seasons()).toHaveAttribute('aria-expanded', 'false');
    // 「元に戻す」で季節のセットに戻ったときも、印が見えるように開く
    rerender(<LpThemePicker config={applyLpTheme(editConfig, sunflower)} onChange={vi.fn()} />);
    expect(screen.getByRole('button', { pressed: true })).toHaveTextContent('ひまわり');
    await userEvent.click(seasons());
    expect(screen.queryByRole('button', { name: 'ひまわり' })).toBeNull();
    // 季節のセットどうしで戻ったときも同じ
    rerender(<LpThemePicker config={applyLpTheme(editConfig, sakura)} onChange={vi.fn()} />);
    expect(screen.getByRole('button', { pressed: true })).toHaveTextContent('さくら');
  });
});
