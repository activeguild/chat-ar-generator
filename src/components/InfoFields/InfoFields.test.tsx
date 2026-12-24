import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { InfoFields } from './InfoFields';

const setup = (info: { heading: string; text: string } | null, errors: string[] = []) => {
  const onChange = vi.fn();
  const errorsAt = vi.fn((key: string) => (key === 'heading' ? errors : []));
  render(<InfoFields info={info} note="添える文" errorsAt={errorsAt} onChange={onChange} />);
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
