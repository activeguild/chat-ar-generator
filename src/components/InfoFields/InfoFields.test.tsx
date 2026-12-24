import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ObjectInfo } from '../../lib/ar360/config';
import { InfoFields } from './InfoFields';

const setup = (info: ObjectInfo | null, errors: string[] = [], at = 'heading', lot = false) => {
  const onChange = vi.fn();
  const errorsAt = vi.fn((key: string) => (key === at ? errors : []));
  render(
    <InfoFields info={info} note="添える文" lot={lot} errorsAt={errorsAt} onChange={onChange} />,
  );
  return onChange;
};

describe('InfoFields（押すと出る説明の欄）', () => {
  it('付いていなければチェックだけを出し、入れると見出しの初めの値を渡す', () => {
    const onChange = setup(null);
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByText('添える文')).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: '押すと説明を出す' }));
    expect(onChange).toHaveBeenCalledWith({ heading: '見出し', text: '' });
  });

  it('付いていれば欄と添える文・誤りを出し、直した所だけを変えて渡す。外すと undefined を渡す', () => {
    const onChange = setup({ heading: '月', text: '明かり' }, ['1 文字以上にしてください']);
    expect(screen.getByText('添える文')).toBeDefined();
    expect(screen.getByText('1 文字以上にしてください')).toBeDefined();
    fireEvent.change(screen.getByLabelText('説明の見出し（30 文字まで）'), {
      target: { value: '星' },
    });
    expect(onChange).toHaveBeenLastCalledWith({ heading: '星', text: '明かり' });
    fireEvent.change(screen.getByLabelText('説明の文（200 文字まで）'), {
      target: { value: '光' },
    });
    expect(onChange).toHaveBeenLastCalledWith({ heading: '月', text: '光' });
    fireEvent.click(screen.getByRole('checkbox', { name: '押すと説明を出す' }));
    expect(onChange).toHaveBeenLastCalledWith(undefined);
  });
});

describe('InfoFields のくじ（ar360-tap-lot.md の R5）', () => {
  const GOOD = { heading: '大吉', text: 'よい年' };
  const others = [
    { heading: '中吉', text: '' },
    { heading: '小吉', text: '' },
  ];
  const LOT = { ...GOOD, others };
  const lotCheck = () =>
    screen.queryByRole('checkbox', { name: 'くじにする（押すたびに、結果のどれか 1 つが出る）' });
  const add = () => screen.getByRole('button', { name: '結果を足す' });

  it('くじにできない所（画像トラッキング）では出さない。できる所では、入れると結果 2 を足す', () => {
    setup(GOOD);
    expect(lotCheck()).toBeNull();
    cleanup();
    const onChange = setup(GOOD, [], '', true);
    expect(lotCheck()).not.toBeChecked();
    expect(screen.queryByRole('button', { name: '結果を足す' })).toBeNull();
    fireEvent.click(lotCheck() as HTMLElement);
    expect(onChange).toHaveBeenCalledWith({
      ...GOOD,
      others: [{ heading: '結果 2', text: '' }],
    });
  });

  it('結果ごとの見出しと文を直せ、足す・消すことができる。外すと結果 1 だけの説明に戻す', () => {
    const onChange = setup(LOT, ['1 文字以上にしてください'], 'others.1.heading', true);
    fireEvent.change(screen.getByLabelText('結果 1 の見出し（30 文字まで）'), {
      target: { value: '超大吉' },
    });
    expect(onChange).toHaveBeenLastCalledWith({ ...LOT, heading: '超大吉' });
    fireEvent.change(screen.getByLabelText('結果 2 の文（200 文字まで）'), {
      target: { value: 'あせらずに' },
    });
    expect(onChange).toHaveBeenLastCalledWith({
      ...GOOD,
      others: [{ heading: '中吉', text: 'あせらずに' }, others[1]],
    });
    const third = screen.getByLabelText('結果 3 の見出し（30 文字まで）');
    expect(third).toHaveAccessibleDescription('1 文字以上にしてください');
    fireEvent.change(third, { target: { value: '凶' } });
    expect(onChange).toHaveBeenLastCalledWith({
      ...GOOD,
      others: [others[0], { heading: '凶', text: '' }],
    });
    fireEvent.click(add());
    expect(onChange).toHaveBeenLastCalledWith({
      ...GOOD,
      others: [...others, { heading: '結果 4', text: '' }],
    });
    fireEvent.click(screen.getByRole('button', { name: '結果 2 を消す' }));
    expect(onChange).toHaveBeenLastCalledWith({ ...GOOD, others: [others[1]] });
    fireEvent.click(lotCheck() as HTMLElement);
    expect(onChange).toHaveBeenLastCalledWith(GOOD);
  });

  it('合わせて 2 個なら消せず、10 個なら足せない', () => {
    setup({ ...GOOD, others: others.slice(0, 1) }, [], '', true);
    expect(screen.getByRole('button', { name: '結果 2 を消す' })).toBeDisabled();
    expect(add()).toBeEnabled();
    cleanup();
    const nine = Array.from({ length: 9 }, () => ({ heading: '吉', text: '' }));
    setup({ ...GOOD, others: nine }, [], '', true);
    expect(add()).toBeDisabled();
    expect(screen.getByRole('button', { name: '結果 10 を消す' })).toBeEnabled();
    cleanup();
    setup({ ...GOOD, others: nine.slice(1) }, [], '', true);
    expect(add()).toBeEnabled();
  });
});
