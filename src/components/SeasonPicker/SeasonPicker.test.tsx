import { existsSync } from 'node:fs';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import type { Ar360Config } from '../../lib/ar360/config';
import { SeasonPicker } from './SeasonPicker';

const onChange = vi.fn();

function Harness({ start = editConfig }: { start?: Ar360Config }) {
  const [config, setConfig] = useState(start);
  return (
    <SeasonPicker
      config={config}
      onChange={(next, separate) => {
        onChange(next, separate);
        setConfig(next);
      }}
    />
  );
}

const buttons = () => within(screen.getByRole('list')).getAllByRole('button');
const pressed = () =>
  buttons()
    .filter((b) => b.getAttribute('aria-pressed') === 'true')
    .map((b) => b.textContent);
const LP = /LP の背景が「.+」なので、LP の背景も変わります。文字が読めるかを確かめてください/;
const SAME_SCENE = '景色めぐり・全部見つけたときの景色に同じ景色があれば、そちらからは外れます';
const SOUND = '音を消せるように、体験中の UI で「音のボタン」を出すのがおすすめです';

describe('SeasonPicker', () => {
  it('10 種類を、景色の絵つきで 1 年の順に並べる', () => {
    render(<Harness />);
    expect(screen.getByRole('list')).toHaveAccessibleName('季節・行事の見本');
    expect(buttons().map((b) => b.textContent)).toEqual([
      'お正月',
      'バレンタイン',
      'さくら',
      'あじさい',
      '夏祭り',
      'ひまわり',
      '紅葉',
      'ハロウィン',
      'クリスマス',
      '雪',
    ]);
    const images = buttons().map((b) => b.querySelector('img')?.getAttribute('src'));
    expect(images[4]).toBe('/scenes/summer-festival-night.jpg');
    // 絵が読めないと画像ごと消えて気づきにくい
    for (const image of images) expect(existsSync(`public${image}`)).toBe(true);
    expect(pressed()).toEqual([]);
    expect(screen.getByText(/物の形・場所・文字は変わりません/)).toBeInTheDocument();
  });

  it('押すと、元に戻す 1 回分として設定を渡し、選んだ見た目になる。押し直しても渡さない', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: '雪' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ background: { type: 'scene', scene: 'snow-forest-dusk' } }),
      true,
    );
    expect(pressed()).toEqual(['雪']);
    await userEvent.click(screen.getByRole('button', { name: '雪' }));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('LP に景色を映している・景色めぐりがある・音のボタンが無いときだけ、その断りを出す', async () => {
    const { unmount } = render(
      <Harness
        start={{
          ...editConfig,
          features: { ...editConfig.features, sceneTour: ['candy-land'] },
          lp: { ...editConfig.lp, background: { type: 'blurredPanorama' } },
          ui: { ...editConfig.ui, sound: 'none' },
        }}
      />,
    );
    expect(screen.queryByText(SOUND)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: '雪' }));
    for (const text of [LP, SAME_SCENE, SOUND]) expect(screen.getByText(text)).toBeInTheDocument();
    unmount();
    render(<Harness start={{ ...editConfig, ui: { ...editConfig.ui, sound: 'top' } }} />);
    await userEvent.click(screen.getByRole('button', { name: '雪' }));
    for (const text of [LP, SAME_SCENE, SOUND]) expect(screen.queryByText(text)).toBeNull();
  });

  it('断りの文が消えても、見本の位置がずれないように高さを残す', async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(60);
    render(
      <Harness
        start={{
          ...editConfig,
          features: { ...editConfig.features, sceneTour: ['autumn-garden-day'] },
          ui: { ...editConfig.ui, sound: 'top' },
        }}
      />,
    );
    const box = screen.getByText(SAME_SCENE).parentElement?.parentElement;
    await userEvent.click(screen.getByRole('button', { name: '紅葉' }));
    expect(screen.queryByText(SAME_SCENE)).toBeNull();
    expect(box).toHaveStyle({ minHeight: '60px' });
  });

  it.each([true, false])(
    '全部見つけたときの景色があるときも（見つけるゲーム: %s）、同じ景色が外れることを出す',
    (findGame) => {
      render(
        <Harness
          start={{
            ...editConfig,
            features: { ...editConfig.features, findGame, clearScene: 'candy-land' },
          }}
        />,
      );
      expect(screen.getByText(SAME_SCENE)).toBeInTheDocument();
    },
  );
});
