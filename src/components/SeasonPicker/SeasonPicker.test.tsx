import { existsSync } from 'node:fs';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import type { ArConfig } from '../../lib/ar/config';
import { SEASONS } from '../../lib/ar360/seasons';
import { SeasonPicker } from './SeasonPicker';

const onChange = vi.fn();

function Harness({ start = editConfig }: { start?: ArConfig }) {
  const [config, setConfig] = useState<ArConfig>(start);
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
    expect(screen.getByText(/物の形・場所・文字と、花火は変わりません/)).toBeInTheDocument();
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

describe('SeasonPicker（画像トラッキング。editor-part-season-sets.md）', () => {
  const at = { x: 0, y: 0, z: 0, size: 0.5, tilt: 90, appear: 'fade' } as const;
  const shape = { type: 'shape', shape: 'box', spin: true, color: '#000000', ...at } as const;
  const start: ArConfig = { ...itConfig, parts: [shape], ui: { sound: 'bottom' } };

  it('同じ 10 種類を、周囲の演出の絵と色の帯つきで並べ、変わる物を書く', () => {
    render(<Harness start={start} />);
    expect(buttons().map((b) => b.textContent)).toHaveLength(10);
    const images = buttons().map((b) => b.querySelector('img')?.getAttribute('src'));
    expect(images[4]).toBe('/ambients/lanterns.jpg');
    expect(new Set(images).size).toBe(10);
    for (const image of images) expect(existsSync(`public${image}`)).toBe(true);
    const bar = [...(buttons()[4] as HTMLElement).querySelectorAll('.colors > span')];
    expect(bar.map((s) => (s as HTMLElement).style.background)).toEqual([
      'rgb(255, 90, 60)',
      'rgb(255, 210, 63)',
      'rgb(63, 193, 240)',
      'rgb(255, 255, 255)',
      'rgb(255, 126, 182)',
    ]);
    expect(
      screen.getByText(
        '周囲の演出・環境音と、3D の形・タップの演出の色が、まとめて変わります。部品の場所・文字、文字・カード・リンクのボタンの色、花火と、かざす画像は変わりません。見本の絵は、周囲の演出の例です。ハロウィンのきらめきは、暗い画像の上で映えます。LP の見た目は、「LP を編集」の「見た目のセット」で同じ季節を選べます',
      ),
    ).toBeInTheDocument();
    // 光を足して描く演出は明るい画像の上で見えない。セットが増えたら、上の文に名前を足す
    const glowing = SEASONS.filter(({ ambient }) =>
      ['sparkle', 'fireflies', 'shootingStars'].includes(ambient.type),
    );
    expect(glowing.map((s) => s.name)).toEqual(['ハロウィン']);
    expect(screen.queryByText(/景色・周囲の演出/)).toBeNull();
  });

  it('色を変えられる物が無ければ、色の帯を出さない', () => {
    render(<Harness start={itConfig} />);
    expect(document.querySelector('.colors')).toBeNull();
  });

  it('音のボタンが無いときだけ、環境音が付いた後におすすめを出す。360 度だけの断りは出さない', async () => {
    const { unmount } = render(<Harness start={{ ...start, ui: { sound: 'none' } }} />);
    expect(screen.queryByText(SOUND)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: '雪' }));
    expect(pressed()).toEqual(['雪']);
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ parts: [{ ...shape, color: '#5AA9E6' }] }),
      true,
    );
    expect(screen.getByText(SOUND)).toBeInTheDocument();
    expect(screen.queryByText(SAME_SCENE)).toBeNull();
    unmount();
    render(<Harness start={start} />);
    await userEvent.click(screen.getByRole('button', { name: '雪' }));
    expect(screen.queryByText(SOUND)).toBeNull();
  });
});
