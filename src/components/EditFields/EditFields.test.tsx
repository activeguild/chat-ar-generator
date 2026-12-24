import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  CheckField,
  ColorField,
  DateTimeField,
  FieldGroup,
  NumberField,
  SelectField,
  TextField,
} from './EditFields';

describe('TextField', () => {
  it('チェックの誤りは、その欄の説明に出す', () => {
    const { rerender } = render(<CheckField label="出す" checked onChange={() => {}} />);
    expect(screen.getByLabelText('出す')).toHaveAttribute('aria-invalid', 'false');
    rerender(<CheckField label="出す" checked errors={['書けません']} onChange={() => {}} />);
    expect(screen.getByLabelText('出す')).toBeInvalid();
    expect(screen.getByLabelText('出す')).toHaveAccessibleDescription('書けません');
  });

  it('ラベルで引けて、書くたびに値を渡す。誤りは欄の下に出し、欄を誤りとして示す', async () => {
    const onChange = vi.fn();
    const { rerender } = render(<TextField label="文言" value="あ" onChange={onChange} />);
    const input = screen.getByLabelText('文言');
    expect(input.tagName).toBe('INPUT');
    expect(input).toHaveValue('あ');
    expect(input).toHaveAttribute('aria-invalid', 'false');
    expect(input).not.toHaveAttribute('aria-describedby');
    // 誤りが無いときは、誤りの欄そのものを出さない
    expect(document.querySelector('.error')).toBeNull();
    await userEvent.type(input, 'い');
    expect(onChange).toHaveBeenLastCalledWith('あい');
    rerender(
      <TextField label="文言" value="" errors={['1 文字以上', '必須']} onChange={onChange} />,
    );
    expect(input).toHaveAttribute('aria-invalid', 'true');
    const error = document.getElementById(input.getAttribute('aria-describedby') as string);
    expect(error).toHaveTextContent('1 文字以上 / 必須');
    expect(error).toHaveClass('error');
  });

  it('複数行なら textarea', async () => {
    const onChange = vi.fn();
    const { rerender } = render(<TextField label="本文" multiline value="a" onChange={onChange} />);
    const area = screen.getByLabelText('本文');
    expect(area.tagName).toBe('TEXTAREA');
    expect(area).toHaveAttribute('aria-invalid', 'false');
    fireEvent.change(area, { target: { value: 'a\nb' } });
    expect(onChange).toHaveBeenLastCalledWith('a\nb');
    rerender(<TextField label="本文" multiline value="" errors={['x']} onChange={onChange} />);
    expect(area).toHaveAttribute('aria-invalid', 'true');
    expect(area).toHaveAccessibleDescription('x');
  });
});

describe('DateTimeField', () => {
  it('日付と時刻の入力欄で、書いた値と、消したときの空の文字を渡す。誤りは欄の説明に出す', () => {
    const onChange = vi.fn();
    const props = { label: '日時', value: '2026-12-31T18:00', onChange };
    const { rerender } = render(<DateTimeField {...props} />);
    const input = screen.getByLabelText('日時');
    expect(input).toHaveAttribute('type', 'datetime-local');
    expect(input).toHaveAttribute('max', '9999-12-31T23:59');
    expect(input).toHaveValue('2026-12-31T18:00');
    expect(input).toHaveAttribute('aria-invalid', 'false');
    fireEvent.change(input, { target: { value: '2027-01-05T09:30' } });
    expect(onChange).toHaveBeenLastCalledWith('2027-01-05T09:30');
    fireEvent.change(input, { target: { value: '' } });
    expect(onChange).toHaveBeenLastCalledWith('');
    rerender(<DateTimeField {...props} errors={['日時を入れてください']} />);
    expect(input).toBeInvalid();
    expect(input).toHaveAccessibleDescription('日時を入れてください');
  });
});

describe('NumberField', () => {
  it('数を渡し、空にしたら NaN を渡す（NaN は空として出す）', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <NumberField label="大きさ" value={1.5} min={0.2} max={3} step={0.1} onChange={onChange} />,
    );
    const input = screen.getByLabelText('大きさ');
    expect(input).toHaveAttribute('type', 'number');
    expect(input).toHaveAttribute('min', '0.2');
    expect(input).toHaveAttribute('max', '3');
    expect(input).toHaveAttribute('step', '0.1');
    expect(input).toHaveValue(1.5);
    expect(input).toHaveAttribute('aria-invalid', 'false');
    fireEvent.change(input, { target: { value: '2.5' } });
    expect(onChange).toHaveBeenLastCalledWith(2.5);
    fireEvent.change(input, { target: { value: '' } });
    expect(onChange).toHaveBeenLastCalledWith(Number.NaN);
    rerender(
      <NumberField
        label="大きさ"
        value={Number.NaN}
        min={0.2}
        max={3}
        step={0.1}
        errors={['数にしてください']}
        onChange={onChange}
      />,
    );
    expect(input).toHaveValue(null);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('数にしてください');
  });
});

// 空・「-」だけの途中の値を捨て、範囲で止める親（3D の位置の欄と同じ使い方）
function Clamped() {
  const [value, setValue] = useState(5);
  return (
    <NumberField
      label="Z"
      value={value}
      min={-20}
      max={20}
      step={0.1}
      onChange={(v) => {
        if (!Number.isNaN(v)) setValue(Math.min(v, 20));
      }}
    />
  );
}

describe('NumberField の打ちかけの値', () => {
  it('空にした途中は元の値へ戻さず、続けて打った値を渡す。外れたら親の値を出す', () => {
    render(<Clamped />);
    const input = screen.getByLabelText('Z');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '' } });
    expect(input).toHaveValue(null);
    fireEvent.change(input, { target: { value: '-4' } });
    expect(input).toHaveValue(-4);
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    expect(input).toHaveValue(-4);
  });

  it('空にした後に親が値を戻したら（元に戻す）、その値を出す', () => {
    const field = (value: number) => (
      <NumberField label="Z" value={value} min={0} max={9} step={1} onChange={() => {}} />
    );
    const { rerender } = render(field(5));
    const input = screen.getByLabelText('Z');
    // 親が空（NaN）を受け取ってから、空にする前の 5 に戻す
    fireEvent.change(input, { target: { value: '' } });
    rerender(field(Number.NaN));
    expect(input).toHaveValue(null);
    rerender(field(5));
    expect(input).toHaveValue(5);
    // 親が空を捨てた（5 のまま）後に、別の値へ変える
    fireEvent.change(input, { target: { value: '' } });
    expect(input).toHaveValue(null);
    rerender(field(3));
    expect(input).toHaveValue(3);
  });

  it('親が値を変えたら（範囲で止めた）、その値を出す', () => {
    render(<Clamped />);
    const input = screen.getByLabelText('Z');
    fireEvent.change(input, { target: { value: '30' } });
    expect(input).toHaveValue(20);
    fireEvent.change(input, { target: { value: '7' } });
    expect(input).toHaveValue(7);
  });
});

describe('ColorField', () => {
  it('見本から選ぶと大文字の #RRGGBB、文字でも書ける。正しくない値の間は見本を黒にする', async () => {
    const onChange = vi.fn();
    const { rerender } = render(<ColorField label="色" value="#FF8800" onChange={onChange} />);
    const swatch = screen.getByLabelText('色の見本');
    expect(swatch).toHaveAttribute('type', 'color');
    expect(swatch).toHaveValue('#ff8800');
    fireEvent.change(swatch, { target: { value: '#00aa88' } });
    expect(onChange).toHaveBeenLastCalledWith('#00AA88');
    const text = screen.getByLabelText('色');
    expect(text).toHaveValue('#FF8800');
    expect(text).toHaveAttribute('aria-invalid', 'false');
    await userEvent.type(text, '1');
    expect(onChange).toHaveBeenLastCalledWith('#FF88001');
    rerender(<ColorField label="色" value="red" errors={['#RRGGBB']} onChange={onChange} />);
    expect(swatch).toHaveValue('#000000');
    expect(text).toHaveAttribute('aria-invalid', 'true');
    expect(text).toHaveAccessibleDescription('#RRGGBB');
    rerender(<ColorField label="色" value="#FFFFFF1" onChange={onChange} />);
    expect(swatch).toHaveValue('#000000');
    rerender(<ColorField label="色" value="x#FFFFFF" onChange={onChange} />);
    expect(swatch).toHaveValue('#000000');
  });
});

describe('SelectField', () => {
  it('選択肢を出し、選んだ値を渡す', async () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <SelectField
        label="揃え"
        value="left"
        options={[
          { value: 'left', label: '左' },
          { value: 'center', label: '中央' },
        ]}
        onChange={onChange}
      />,
    );
    const select = screen.getByLabelText('揃え');
    expect([...select.querySelectorAll('option')].map((o) => [o.value, o.textContent])).toEqual([
      ['left', '左'],
      ['center', '中央'],
    ]);
    expect(select).toHaveValue('left');
    expect(select).toHaveAttribute('aria-invalid', 'false');
    await userEvent.selectOptions(select, 'center');
    expect(onChange).toHaveBeenLastCalledWith('center');
    rerender(
      <SelectField
        label="揃え"
        value="left"
        options={[{ value: 'left', label: '左' }]}
        errors={['合いません']}
        onChange={onChange}
      />,
    );
    expect(select).toHaveAttribute('aria-invalid', 'true');
    expect(select).toHaveAccessibleDescription('合いません');
  });
});

describe('CheckField / FieldGroup', () => {
  it('チェックの ON/OFF を渡す。まとまりは見出しつきの group', async () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <FieldGroup title="機能">
        <CheckField label="花火" checked={false} onChange={onChange} />
      </FieldGroup>,
    );
    expect(screen.getByRole('group', { name: '機能' })).toBeInTheDocument();
    const box = screen.getByRole('checkbox', { name: '花火' });
    expect(box).not.toBeChecked();
    await userEvent.click(box);
    expect(onChange).toHaveBeenLastCalledWith(true);
    rerender(
      <FieldGroup title="機能">
        <CheckField label="花火" checked onChange={onChange} />
      </FieldGroup>,
    );
    await userEvent.click(box);
    expect(onChange).toHaveBeenLastCalledWith(false);
  });
});
