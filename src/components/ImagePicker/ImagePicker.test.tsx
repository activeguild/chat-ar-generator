import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ImagePicker } from './ImagePicker';

const uploads = [
  { file: 'image-1.jpg', width: 8192, height: 4096, bytes: 9_000_000 },
  { file: 'image-2.png', width: 512, height: 512, bytes: 1000 },
];

const MB = 1024 * 1024;
const fileOf = (size: number, type = 'image/png', name = 'a.png') => {
  const file = new File(['x'], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
};

describe('ImagePicker', () => {
  it('アップロード済みから、使い道の上限に収まる画像だけを選べる', async () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <ImagePicker
        label="画像"
        purpose="lp"
        uploads={uploads}
        value="image-2.png"
        onChange={onChange}
        onUpload={vi.fn()}
      />,
    );
    const select = screen.getByLabelText('画像');
    expect([...select.querySelectorAll('option')].map((o) => o.textContent)).toEqual([
      'image-2.png（512×512）',
    ]);
    expect(select).toHaveValue('image-2.png');
    rerender(
      <ImagePicker
        label="画像"
        purpose="background"
        uploads={uploads}
        value={null}
        onChange={onChange}
        onUpload={vi.fn()}
      />,
    );
    expect([...select.querySelectorAll('option')].map((o) => [o.value, o.textContent])).toEqual([
      ['', '選んでください'],
      ['image-1.jpg', 'image-1.jpg（8192×4096）'],
      ['image-2.png', 'image-2.png（512×512）'],
    ]);
    await userEvent.selectOptions(select, 'image-1.jpg');
    expect(onChange).toHaveBeenLastCalledWith('image-1.jpg');
  });

  it('新しくアップロードすると、保存した画像を選ぶ。送っている間はボタンを押せない', async () => {
    const onChange = vi.fn();
    let finish = (_: unknown) => {};
    const onUpload = vi.fn(
      () =>
        new Promise<(typeof uploads)[number]>((resolve) => {
          finish = resolve as never;
        }),
    );
    render(
      <ImagePicker
        label="ロゴ"
        purpose="lp"
        uploads={[]}
        value={null}
        onChange={onChange}
        onUpload={onUpload}
      />,
    );
    const button = screen.getByRole('button', { name: '新しくアップロード' });
    const input = screen.getByLabelText('ロゴをアップロード') as HTMLInputElement;
    expect(input).toHaveAttribute('type', 'file');
    expect(input).toHaveAttribute('accept', 'image/jpeg,image/png');
    const click = vi.spyOn(input, 'click');
    await userEvent.click(button);
    expect(click).toHaveBeenCalled();
    const file = fileOf(5 * MB);
    await userEvent.upload(input, file);
    expect(onUpload).toHaveBeenCalledWith(file, 'lp');
    expect(input.value).toBe('');
    expect(screen.getByRole('button', { name: 'アップロード中…' })).toBeDisabled();
    finish({ file: 'image-3.png', width: 2, height: 1, bytes: 33 });
    await screen.findByRole('button', { name: '新しくアップロード' });
    expect(onChange).toHaveBeenCalledWith('image-3.png');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('送っている間に設定が変わったら、終わったときは最新の onChange で知らせる。消えていたら onUploadedAway で知らせる', async () => {
    let finish = (_: unknown) => {};
    const onUpload = vi.fn(
      () =>
        new Promise<(typeof uploads)[number]>((resolve) => {
          finish = resolve as never;
        }),
    );
    const before = vi.fn();
    const after = vi.fn();
    const awayBefore = vi.fn();
    const awayAfter = vi.fn();
    const picker = (onChange: (file: string) => void, onUploadedAway = awayBefore) => (
      <ImagePicker
        label="ロゴ"
        purpose="lp"
        uploads={[]}
        value={null}
        onChange={onChange}
        onUpload={onUpload}
        onUploadedAway={onUploadedAway}
      />
    );
    const { rerender, unmount } = render(picker(before));
    await userEvent.upload(screen.getByLabelText('ロゴをアップロード'), fileOf(10));
    rerender(picker(after, awayAfter));
    finish({ file: 'image-4.png', width: 2, height: 1, bytes: 33 });
    await screen.findByRole('button', { name: '新しくアップロード' });
    expect(before).not.toHaveBeenCalled();
    expect(after).toHaveBeenCalledWith('image-4.png');

    await userEvent.upload(screen.getByLabelText('ロゴをアップロード'), fileOf(10));
    unmount();
    finish({ file: 'image-5.png', width: 2, height: 1, bytes: 33 });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(after).toHaveBeenCalledTimes(1);
    expect(awayBefore).not.toHaveBeenCalled();
    expect(awayAfter).toHaveBeenCalledExactlyOnceWith('image-5.png');
  });

  it('上限を超える・JPEG/PNG でないファイルは送らずに断る（種類が分からなければ送る）', async () => {
    const onUpload = vi.fn(async () => ({ file: 'image-1.png', width: 1, height: 1, bytes: 1 }));
    const { rerender } = render(
      <ImagePicker
        label="画像"
        purpose="lp"
        uploads={[]}
        value={null}
        onChange={vi.fn()}
        onUpload={onUpload}
      />,
    );
    const input = () => screen.getByLabelText('画像をアップロード') as HTMLInputElement;
    await userEvent.upload(input(), fileOf(5 * MB + 1));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'LP の画像は JPEG か PNG の 5 MB 以下・4096×4096 画素以下にしてください',
    );
    await userEvent.upload(input(), fileOf(10, 'image/gif', 'a.gif'), { applyAccept: false });
    expect(onUpload).not.toHaveBeenCalled();
    await userEvent.upload(input(), fileOf(10, 'image/jpeg', 'a.jpg'));
    expect(onUpload).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
    await userEvent.upload(input(), fileOf(10, '', 'a'), { applyAccept: false });
    expect(onUpload).toHaveBeenCalledTimes(2);

    rerender(
      <ImagePicker
        label="画像"
        purpose="background"
        uploads={[]}
        value={null}
        onChange={vi.fn()}
        onUpload={onUpload}
      />,
    );
    await userEvent.upload(input(), fileOf(10 * MB + 1));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'JPEG か PNG の 10 MB 以下の画像を選んでください',
    );
    await userEvent.upload(input(), fileOf(10 * MB));
    expect(onUpload).toHaveBeenCalledTimes(3);
    // ファイルを選ばずに閉じたときは何もしない
    fireEvent.change(input(), { target: { files: [] } });
    expect(onUpload).toHaveBeenCalledTimes(3);
  });

  it('送るのに失敗したら文言を出して、選んでいる画像は変えない', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onChange = vi.fn();
    const onUpload = vi
      .fn()
      .mockRejectedValueOnce(new Error('画像は 8192×4096 画素以下にしてください'))
      .mockRejectedValueOnce('?');
    render(
      <ImagePicker
        label="背景"
        purpose="background"
        uploads={[]}
        value={null}
        onChange={onChange}
        onUpload={onUpload}
      />,
    );
    const input = screen.getByLabelText('背景をアップロード');
    await userEvent.upload(input, fileOf(10));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '画像は 8192×4096 画素以下にしてください',
    );
    expect(screen.getByRole('alert')).toHaveClass('error');
    await userEvent.upload(input, fileOf(10));
    await vi.waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'JPEG か PNG の 10 MB 以下の画像を選んでください',
      ),
    );
    expect(screen.getByRole('button', { name: '新しくアップロード' })).toBeEnabled();
    expect(onChange).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledTimes(2);
  });
});
