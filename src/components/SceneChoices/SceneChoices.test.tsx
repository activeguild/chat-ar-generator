import { A2uiSurface } from '@a2ui/react';
import { MessageProcessor } from '@a2ui/web_core';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SceneChoices, sceneChoicesCatalog } from './SceneChoices';

const options = [
  { label: '昼の海辺', value: 'beach-day', image: '/scenes/beach-day.jpg' },
  { label: '海の中', value: 'underwater-reef', image: '/scenes/underwater-reef.jpg' },
  { label: 'おまかせ', value: 'any' },
];

const pressed = () =>
  screen
    .getAllByRole('button')
    .filter((b) => b.getAttribute('aria-pressed') === 'true')
    .map((b) => b.textContent);

describe('SceneChoices', () => {
  it('景色の選択肢には見本の画像と文を、ほかの選択肢には文だけを出す', () => {
    render(
      <SceneChoices options={options} multiple={false} value={undefined} setValue={vi.fn()} />,
    );
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['昼の海辺', '海の中', 'おまかせ']);
    expect(buttons.map((b) => b.querySelector('img')?.getAttribute('src'))).toEqual([
      '/scenes/beach-day.jpg',
      '/scenes/underwater-reef.jpg',
      undefined,
    ]);
    expect(buttons[0]?.querySelector('img')).toHaveAttribute('alt', '');
    expect(pressed()).toEqual([]);
  });

  it('1 つだけ選ぶ質問では、押した 1 つに替わり、押し直しても外れない', async () => {
    const setValue = vi.fn();
    render(
      <SceneChoices options={options} multiple={false} value={['beach-day']} setValue={setValue} />,
    );
    expect(pressed()).toEqual(['昼の海辺']);
    await userEvent.click(screen.getByRole('button', { name: '海の中' }));
    expect(setValue).toHaveBeenLastCalledWith(['underwater-reef']);
    await userEvent.click(screen.getByRole('button', { name: '昼の海辺' }));
    expect(setValue).toHaveBeenLastCalledWith(['beach-day']);
  });

  it('複数選べる質問では、押すたびに選ぶ・外す', async () => {
    const setValue = vi.fn();
    render(<SceneChoices options={options} multiple value={['beach-day']} setValue={setValue} />);
    await userEvent.click(screen.getByRole('button', { name: '海の中' }));
    expect(setValue).toHaveBeenLastCalledWith(['beach-day', 'underwater-reef']);
    await userEvent.click(screen.getByRole('button', { name: '昼の海辺' }));
    expect(setValue).toHaveBeenLastCalledWith([]);
  });

  it('A2UI のサーフェスの中で、押した選択肢がデータに入る', async () => {
    const processor = new MessageProcessor([sceneChoicesCatalog]);
    processor.processMessages([
      { version: '1.0', createSurface: { surfaceId: 's', catalogId: sceneChoicesCatalog.id } },
      {
        version: '1.0',
        updateComponents: {
          surfaceId: 's',
          components: [
            {
              id: 'root',
              component: 'SceneChoices',
              options,
              multiple: false,
              value: { '@path': '/choices' },
            },
          ],
        },
      },
      { version: '1.0', updateDataModel: { surfaceId: 's', path: '/', value: { choices: [] } } },
    ]);
    const surface = processor.getSurface('s') as NonNullable<
      ReturnType<typeof processor.getSurface>
    >;
    await act(async () => {
      render(<A2uiSurface surface={surface} />);
    });
    await userEvent.click(await screen.findByRole('button', { name: '海の中' }));
    expect(surface.dataModel.get('/choices')).toEqual(['underwater-reef']);
    expect(pressed()).toEqual(['海の中']);
  });
});
