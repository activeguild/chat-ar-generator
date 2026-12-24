import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { iconOf } from '../../../test/iconOf';
import { IdeaForm } from './IdeaForm';

const box = () => screen.getByRole('textbox', { name: '作りたいものを書いて始める' });
const submit = () => screen.getByRole('button', { name: '作る' });

describe('IdeaForm', () => {
  it('何も書いていない・空白と改行だけのときは押せない', async () => {
    render(<IdeaForm disabled={false} creating={false} onSubmit={vi.fn()} />);
    expect(submit()).toBeDisabled();
    expect(box()).toHaveAttribute('placeholder', '例: 夏祭りで、金魚を 5 匹集めるゲームを作りたい');
    await userEvent.type(box(), ' 　{Enter}');
    expect(submit()).toBeDisabled();
    await userEvent.type(box(), '夏祭り');
    expect(submit()).toBeEnabled();
    await userEvent.clear(box());
    expect(submit()).toBeDisabled();
  });

  it('押すと、前後の空白・改行を除いた文を渡す。書いた文は残す', async () => {
    const onSubmit = vi.fn();
    render(<IdeaForm disabled={false} creating={false} onSubmit={onSubmit} />);
    await userEvent.type(box(), ' 夏祭り{Enter}金魚{Enter}');
    expect(onSubmit).not.toHaveBeenCalled();
    await userEvent.click(submit());
    expect(onSubmit.mock.calls).toEqual([['夏祭り\n金魚']]);
    expect(box()).toHaveValue(' 夏祭り\n金魚\n');
  });

  it('「作る」に上向き矢印の印を添え、その前に渡された中身を置く', () => {
    render(
      <IdeaForm disabled={false} creating={false} onSubmit={vi.fn()}>
        <button type="button">ほかの始め方</button>
      </IdeaForm>,
    );
    expect(iconOf(submit())).toBe('arrow-up');
    const other = screen.getByRole('button', { name: 'ほかの始め方' });
    expect(other.compareDocumentPosition(submit())).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('見出しとしても読み上げられる', () => {
    render(<IdeaForm disabled={false} creating={false} onSubmit={vi.fn()} />);
    expect(
      screen.getByRole('heading', { level: 2, name: '作りたいものを書いて始める' }),
    ).toBeInTheDocument();
  });

  it('300 文字までしか書けない', async () => {
    render(<IdeaForm disabled={false} creating={false} onSubmit={vi.fn()} />);
    await userEvent.click(box());
    await userEvent.paste('あ'.repeat(301));
    expect(box()).toHaveValue('あ'.repeat(300));
  });

  it('作成中は押せない。この欄から作っているときだけ、そのことを文言で示す', async () => {
    const { rerender } = render(<IdeaForm disabled={false} creating={false} onSubmit={vi.fn()} />);
    await userEvent.type(box(), '夏祭り');
    rerender(<IdeaForm disabled={true} creating={false} onSubmit={vi.fn()} />);
    expect(submit()).toBeDisabled();
    rerender(<IdeaForm disabled={true} creating={true} onSubmit={vi.fn()} />);
    expect(screen.getByRole('button', { name: '作成中…' })).toBeDisabled();
  });
});
