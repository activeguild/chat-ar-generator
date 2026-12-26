import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Info } from '../../lib/ar360/config';
import { InfoFields } from './InfoFields';

const upload = (file: string) => ({ file, width: 1200, height: 800, bytes: 1000 });
const setup = (
  info: Info | null,
  errors: string[] = [],
  onUpload = vi.fn(async () => upload('image-3.jpg')),
) => {
  const onChange = vi.fn();
  const errorsAt = vi.fn((key: string) => (key === 'heading' ? errors : []));
  render(
    <InfoFields
      info={info}
      note="添える文"
      uploads={[upload('image-1.jpg'), upload('image-2.jpg')]}
      errorsAt={errorsAt}
      onChange={onChange}
      onUpload={onUpload}
    />,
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

  it('写真を選び直せ、その場でアップロードでき、外せる（info-photo.md の R6）', async () => {
    const info = { heading: '工場', text: '文', photo: 'image-1.jpg' };
    const onUpload = vi.fn(async () => upload('image-3.jpg'));
    const onChange = setup(info, [], onUpload);
    const picker = screen.getByRole('combobox', { name: '説明の写真（無くてもよい）' });
    expect(picker).toHaveValue('image-1.jpg');
    fireEvent.change(picker, { target: { value: 'image-2.jpg' } });
    expect(onChange).toHaveBeenLastCalledWith({ ...info, photo: 'image-2.jpg' });
    const file = new File(['a'], 'a.jpg', { type: 'image/jpeg' });
    fireEvent.change(screen.getByLabelText('説明の写真（無くてもよい）をアップロード'), {
      target: { files: [file] },
    });
    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith({ ...info, photo: 'image-3.jpg' }),
    );
    expect(onUpload).toHaveBeenCalledWith(file, 'lp');
    fireEvent.click(screen.getByRole('button', { name: '写真を外す' }));
    expect(onChange).toHaveBeenLastCalledWith({ heading: '工場', text: '文' });
  });

  it('写真が無ければ「選んでください」のままで、「写真を外す」を出さない', () => {
    setup({ heading: '工場', text: '' });
    expect(screen.getByRole('combobox')).toHaveDisplayValue('選んでください');
    expect(screen.queryByRole('button', { name: '写真を外す' })).toBeNull();
  });
});
