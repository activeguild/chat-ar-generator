import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SCENES } from '../../lib/ar360/scenes';
import { ScenePicker } from './ScenePicker';

const NOTE = /LP の背景も変わります/;

describe('ScenePicker', () => {
  it('全部の景色を、見本の画像と名前のボタンで並べ、いまの景色を示す', () => {
    render(<ScenePicker value="beach-day" lpBackgroundName={null} onChange={vi.fn()} />);
    const buttons = within(screen.getByRole('list', { name: '景色' })).getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(SCENES.map((s) => s.name));
    expect(buttons.map((b) => b.querySelector('img')?.getAttribute('src'))).toEqual(
      SCENES.map((s) => `/scenes/${s.id}.jpg`),
    );
    const pressed = screen.getAllByRole('button', { pressed: true });
    expect(pressed.map((b) => b.textContent)).toEqual(['昼の海辺']);
    expect(screen.queryByText(NOTE)).toBeNull();
  });

  it('押した景色を知らせる', async () => {
    const onChange = vi.fn();
    render(<ScenePicker value="beach-day" lpBackgroundName={null} onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: '竹林の道' }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith('bamboo-path');
  });

  it('LP に背景を映しているときは、LP も変わることを伝える', () => {
    render(
      <ScenePicker
        value="beach-day"
        lpBackgroundName="360 度背景をゆっくり回す"
        onChange={vi.fn()}
      />,
    );
    expect(
      screen.getByText(
        'LP の背景が「360 度背景をゆっくり回す」なので、LP の背景も変わります。文字が読めるかを確かめてください',
      ),
    ).toBeInTheDocument();
  });
});
