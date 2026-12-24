import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ArrowDown, ArrowUp, Palette } from 'lucide-react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { iconOf, looks } from '../../../test/iconOf';
import { EditorRow } from './EditorRow';

function List({ start = null, onMove = () => {} }: { start?: number | null; onMove?: () => void }) {
  const [names, setNames] = useState(['a', 'b', 'c']);
  const [selected, setSelected] = useState(start);
  const move = (from: number, to: number) => {
    const next = [...names];
    next.splice(to, 0, ...next.splice(from, 1));
    setNames(next);
    setSelected(to);
    onMove();
  };
  return (
    <ul>
      {names.map((name, i) => (
        <EditorRow
          // biome-ignore lint/suspicious/noArrayIndexKey: 本物の一覧と同じく番号を key にする
          key={i}
          name={name}
          selected={selected === i}
          onSelect={() => setSelected(i)}
          actions={[
            {
              id: 'up',
              icon: ArrowUp,
              label: '前へ',
              title: '前へ（説明）',
              disabled: i === 0,
              onClick: () => move(i, i - 1),
            },
            {
              id: 'down',
              icon: ArrowDown,
              label: '後ろへ',
              disabled: i === names.length - 1,
              onClick: () => move(i, i + 1),
            },
          ]}
        />
      ))}
    </ul>
  );
}
/** ボタンを押すと、選んでいる行が無くなる */
function Vanishing({ onClick }: { onClick: () => void }) {
  const [selected, setSelected] = useState(true);
  const press = () => {
    onClick();
    setSelected(false);
  };
  return (
    <ul>
      <EditorRow
        name="a"
        selected={selected}
        onSelect={() => {}}
        actions={[{ id: 'up', icon: ArrowUp, label: '前へ', disabled: false, onClick: press }]}
      />
    </ul>
  );
}
const button = (name: string) => screen.getByRole('button', { name });

describe('EditorRow', () => {
  it('ボタンは、選んでいる行の中にだけアイコンで出る。選んでいなければ 1 つも無い', async () => {
    render(<List />);
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['a', 'b', 'c']);
    await userEvent.click(button('b'));
    expect(button('b')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByRole('button').slice(2, 4).map(looks)).toEqual([
      ['前へ', '前へ（説明）', '', 'arrow-up'],
      ['後ろへ', '後ろへ', '', 'arrow-down'],
    ]);
    expect(button('前へ').closest('li')).toBe(button('b').closest('li'));
    expect(button('前へ').closest('li')).toHaveClass('selected');
    expect(button('a').closest('li')).not.toHaveClass('selected');
  });

  it('押して行が替わると、新しく選んだ行の同じボタンにフォーカスが移る。押せなければその行の名前', async () => {
    render(<List start={2} />);
    button('前へ').focus();
    await userEvent.keyboard('{Enter}');
    expect(button('前へ').closest('li')).toHaveTextContent('c');
    expect(button('前へ')).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(button('前へ')).toBeDisabled();
    expect(button('c')).toHaveFocus();
  });

  it('押しても選んでいる行が無ければ、フォーカスを動かさない', async () => {
    const onClick = vi.fn();
    render(<Vanishing onClick={onClick} />);
    await userEvent.click(button('前へ'));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: '前へ' })).toBeNull();
    expect(document.body).toHaveFocus();
  });

  it('印・つかみ印は、渡したときだけ出る。ドラッグの props は行に付く', () => {
    render(
      <ul>
        <EditorRow name="配色" icon={Palette} selected={false} onSelect={() => {}} />
        <EditorRow name="物" selected onSelect={() => {}} drag={{ draggable: true }} />
      </ul>,
    );
    expect(iconOf(button('配色'))).toBe('palette');
    expect(button('物').querySelector('svg')).toBeNull();
    const grip = screen.getByTitle('ドラッグして並べ替え');
    expect(iconOf(grip)).toBe('grip-vertical');
    expect(grip.closest('li')).toHaveAttribute('draggable', 'true');
    expect(button('配色').closest('li')).not.toHaveAttribute('draggable');
  });
});
