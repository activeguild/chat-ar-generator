import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useContext } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { Question } from '../../lib/projects/types';
import { stopSoundSample } from '../../lib/ui/soundSample';
import { QuestionCard } from './QuestionCard';

vi.mock('../../lib/ui/soundSample', () => ({
  playClearSoundSample: vi.fn(),
  playSoundSample: vi.fn(),
  playTapSoundSample: vi.fn(),
  stopSoundSample: vi.fn(),
}));

// A2UI の部品は Lit で非同期に描かれ jsdom では操作できない。サーフェスを受け取る部分だけ差し替え、
// 送信ボタンのアクションはサーフェス自身の dispatchAction で起こす（画面での操作は QA で確かめる）
vi.mock('@a2ui/react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@a2ui/react')>();
  return {
    ...actual,
    A2uiSurface: ({
      surface,
    }: {
      surface: {
        id: string;
        dispatchAction: (p: unknown, id: string) => Promise<void>;
        componentsModel: { get: (id: string) => object | undefined };
      };
    }) => {
      const Markdown = useContext(actual.MarkdownComponentContext);
      const send = (context: object, name = 'answer') =>
        void surface.dispatchAction({ event: { name, context } }, 'submit');
      return (
        <div data-surface={surface.id}>
          {Markdown && <Markdown markdown={'<b>時間帯は？</b>'} />}
          <button
            type="button"
            onClick={() => send({ questionId: 'toolu_1', choices: ['night'], text: ' 星 ' })}
          >
            送信
          </button>
          <button
            type="button"
            onClick={() =>
              send({ questionId: 'toolu_1', parts: [{ choices: ['night'], text: ' 森 ' }] })
            }
          >
            まとめて送信
          </button>
          {surface.componentsModel.get('finish') && (
            <button
              type="button"
              onClick={() => send({ questionId: 'toolu_1', choices: [], text: '' }, 'finish')}
            >
              残りはお任せで仕上げる
            </button>
          )}
          <button type="button" onClick={() => send({ questionId: 1 })}>
            壊れた送信
          </button>
        </div>
      );
    },
  };
});

const question: Question = {
  id: 'toolu_1',
  text: '時間帯は？',
  options: [{ label: '夜', value: 'night' }],
  multiple: false,
  allowText: true,
  image: false,
};

describe('QuestionCard', () => {
  it('質問のサーフェスを描き、文は HTML にせず文字で出す', () => {
    const { container } = render(
      <QuestionCard question={question} disabled={false} finishable={false} onAnswer={vi.fn()} />,
    );
    const region = screen.getByRole('region', { name: '質問' });
    expect(region).toHaveAttribute('aria-busy', 'false');
    expect(region).not.toHaveAttribute('inert');
    expect(container.querySelector('[data-surface="q-toolu_1"]')).not.toBeNull();
    expect(screen.getByText('<b>時間帯は？</b>')).toHaveClass('text');
    expect(container.querySelector('b')).toBeNull();
  });

  it('答えを送って押せなくなったら、環境音の試し聞きを止める（sound-choice-samples.md の R3）', () => {
    const card = (disabled: boolean) => (
      <QuestionCard question={question} disabled={disabled} finishable={false} onAnswer={vi.fn()} />
    );
    const { rerender } = render(card(false));
    expect(stopSoundSample).not.toHaveBeenCalled();
    rerender(card(true));
    expect(stopSoundSample).toHaveBeenCalledTimes(1);
  });

  it('送信ボタンの回答を渡す', async () => {
    const onAnswer = vi.fn();
    render(
      <QuestionCard question={question} disabled={false} finishable={false} onAnswer={onAnswer} />,
    );
    await userEvent.click(screen.getByRole('button', { name: '送信' }));
    await vi.waitFor(() =>
      expect(onAnswer).toHaveBeenCalledWith({
        questionId: 'toolu_1',
        choices: ['night'],
        text: '星',
      }),
    );
  });

  it('まとめた質問では、質問ごとの回答を渡す', async () => {
    const onAnswer = vi.fn();
    render(
      <QuestionCard question={question} disabled={false} finishable={false} onAnswer={onAnswer} />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'まとめて送信' }));
    await vi.waitFor(() =>
      expect(onAnswer).toHaveBeenCalledWith({
        questionId: 'toolu_1',
        choices: [],
        text: '',
        parts: [{ choices: ['night'], text: '森' }],
      }),
    );
  });

  it('残りを任せられるときだけボタンを出し、任せたことを渡す（chat-leave-rest.md）', async () => {
    const onAnswer = vi.fn();
    const name = '残りはお任せで仕上げる';
    const { unmount } = render(
      <QuestionCard question={question} disabled={false} finishable={false} onAnswer={onAnswer} />,
    );
    expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    unmount();
    render(<QuestionCard question={question} disabled={false} finishable onAnswer={onAnswer} />);
    await userEvent.click(screen.getByRole('button', { name }));
    expect(onAnswer).toHaveBeenCalledWith({
      questionId: 'toolu_1',
      choices: [],
      text: '',
      finish: true,
    });
  });

  it('形の崩れたアクションは無視する', async () => {
    const onAnswer = vi.fn();
    render(
      <QuestionCard question={question} disabled={false} finishable={false} onAnswer={onAnswer} />,
    );
    await userEvent.click(screen.getByRole('button', { name: '壊れた送信' }));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(onAnswer).not.toHaveBeenCalled();
  });

  it('景色を選ぶ質問も描き、回答を渡す（scene-choice-samples.md）', async () => {
    const onAnswer = vi.fn();
    const scenes = { ...question, options: [{ label: '昼の海辺', value: 'beach-day' }] };
    const { container } = render(
      <QuestionCard question={scenes} disabled={false} finishable={false} onAnswer={onAnswer} />,
    );
    expect(container.querySelector('[data-surface="q-toolu_1"]')).not.toBeNull();
    await userEvent.click(screen.getByRole('button', { name: '送信' }));
    await vi.waitFor(() => expect(onAnswer).toHaveBeenCalledTimes(1));
  });

  it('返答待ちのあいだは操作できず、送信しても渡さない', async () => {
    const onAnswer = vi.fn();
    const { rerender } = render(
      <QuestionCard question={question} disabled finishable={false} onAnswer={onAnswer} />,
    );
    const region = screen.getByRole('region', { name: '質問', hidden: true });
    expect(region).toHaveAttribute('aria-busy', 'true');
    expect(region).toHaveAttribute('inert');
    screen.getByRole('button', { name: '送信', hidden: true }).click();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(onAnswer).not.toHaveBeenCalled();

    const latest = vi.fn();
    rerender(
      <QuestionCard question={question} disabled={false} finishable={false} onAnswer={latest} />,
    );
    screen.getByRole('button', { name: '送信' }).click();
    await vi.waitFor(() => expect(latest).toHaveBeenCalledTimes(1));
    expect(onAnswer).not.toHaveBeenCalled();
  });
});
