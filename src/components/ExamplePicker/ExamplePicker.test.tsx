import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ExamplePicker } from './ExamplePicker';

describe('ExamplePicker', () => {
  it('見出しと 6 つの例を、名前と使いみちつきのボタンで出す', () => {
    render(<ExamplePicker disabled={false} creating={null} onPick={vi.fn()} />);
    const region = screen.getByRole('region', { name: '例から始める' });
    expect(within(region).getByRole('heading', { level: 2 })).toHaveTextContent('例から始める');
    expect(
      within(region).getByText(
        '選ぶとすぐに動く AR ができます。言葉・色・置く物は、あとからチャットや編集画面で変えられます。',
      ),
    ).toBeInTheDocument();
    expect(
      within(region)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual([
      '夜空の星さがしお店・イベントの回遊',
      '開店のお祝い開店・周年・セール',
      '空飛ぶ水族館観光・子ども向けの体験',
      '港の花火大会夏祭り・夜のイベント',
      '雪のクリスマス冬の店頭・季節の企画',
      'わたしたちの歩み会社の紹介・周年・展示',
    ]);
  });

  it('絵は飾りとして出し、読めなければ同じ大きさの空きにする', () => {
    const { container } = render(
      <ExamplePicker disabled={false} creating={null} onPick={vi.fn()} />,
    );
    const images = container.querySelectorAll('img');
    expect(images).toHaveLength(6);
    // next/image は読み込みの失敗を拾うために src を付け直すので、絶対 URL になる
    expect(new URL((images[0] as HTMLImageElement).src).pathname).toBe('/examples/starHunt.jpg');
    expect(images[0]).toHaveAttribute('alt', '');
    fireEvent.error(images[0] as HTMLImageElement);
    expect(container.querySelectorAll('img')).toHaveLength(5);
    expect(container.querySelectorAll('.picture')).toHaveLength(6);
    expect(screen.getByRole('button', { name: /夜空の星さがし/ })).toBeEnabled();
  });

  it('押した例の id を渡す', async () => {
    const onPick = vi.fn();
    render(<ExamplePicker disabled={false} creating={null} onPick={onPick} />);
    await userEvent.click(screen.getByRole('button', { name: /港の花火大会/ }));
    expect(onPick).toHaveBeenCalledExactlyOnceWith('harborFireworks');
  });

  it('作成中は押せない。押した例にだけ、そのことを出す', () => {
    render(<ExamplePicker disabled creating="aquarium" onPick={vi.fn()} />);
    for (const button of screen.getAllByRole('button')) expect(button).toBeDisabled();
    expect(screen.getByRole('button', { name: /空飛ぶ水族館/ })).toHaveTextContent(
      '空飛ぶ水族館作成中…',
    );
    // 押せないほかの例は薄くするが、押した例は「作成中…」が読めるように薄くしない
    expect(
      screen
        .getAllByRole('button')
        .filter((b) => b.classList.contains('creating'))
        .map((b) => b.textContent),
    ).toEqual(['空飛ぶ水族館作成中…']);
  });
});
