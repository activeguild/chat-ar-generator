import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { iconOf } from '../../../test/iconOf';
import { type CutOut, ImagePicker } from './ImagePicker';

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

const image = (n: number) => ({ file: `image-${n}.png`, width: 9, height: 9, bytes: 1 });
const cutUploads = [1, 2, 3, 4].map(image);

function Picker({ onCutOut, start = 'image-1.png' }: { onCutOut?: CutOut; start?: string }) {
  const [value, setValue] = useState<string | null>(start);
  return (
    <ImagePicker
      label="ロゴ"
      purpose="lp"
      uploads={cutUploads}
      value={value}
      onChange={setValue}
      onUpload={vi.fn()}
      onCutOut={onCutOut}
    />
  );
}

describe('ImagePicker', () => {
  it('選択欄に下向きの印を出す（editor-look.md の R2）', () => {
    render(
      <ImagePicker
        label="欄"
        purpose="lp"
        uploads={[]}
        value={null}
        onChange={vi.fn()}
        onUpload={vi.fn()}
      />,
    );
    expect(iconOf(screen.getByLabelText('欄').parentElement as HTMLElement)).toBe('chevron-down');
  });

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
    expect(iconOf(button)).toBe('upload');
    const input = screen.getByLabelText('ロゴをアップロード') as HTMLInputElement;
    expect(input).toHaveAttribute('type', 'file');
    expect(input).toHaveAttribute('accept', 'image/jpeg,image/png,image/webp,image/avif');
    const click = vi.spyOn(input, 'click');
    await userEvent.click(button);
    expect(click).toHaveBeenCalled();
    expect(screen.getByText('大きな画像は、使える大きさに自動で縮めます')).toBeInTheDocument();
    const file = fileOf(6 * MB);
    await userEvent.upload(input, file);
    expect(onUpload).toHaveBeenCalledWith(file, 'lp');
    expect(input.value).toBe('');
    expect(screen.getByRole('button', { name: 'アップロード中…' })).toBeDisabled();
    finish({ file: 'image-3.png', width: 2, height: 1, bytes: 33 });
    await screen.findByRole('button', { name: '新しくアップロード' });
    expect(onChange).toHaveBeenCalledWith('image-3.png', undefined);
    expect(screen.queryByRole('alert')).toBeNull();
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
    await userEvent.upload(input(), fileOf(100 * MB + 1));
    expect(screen.getByRole('alert')).toHaveTextContent('画像は 100 MB 以下にしてください');
    await userEvent.upload(input(), fileOf(10, 'image/gif', 'a.gif'), { applyAccept: false });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'JPEG・PNG・WebP・AVIF の画像を選んでください',
    );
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
    await userEvent.upload(input(), fileOf(100 * MB + 1));
    expect(screen.getByRole('alert')).toHaveTextContent('画像は 100 MB 以下にしてください');
    await userEvent.upload(input(), fileOf(100 * MB));
    expect(onUpload).toHaveBeenCalledTimes(3);
    // ファイルを選ばずに閉じたときは何もしない
    fireEvent.change(input(), { target: { files: [] } });
    expect(onUpload).toHaveBeenCalledTimes(3);
  });

  it('理由が出たまま、送る前に断ったときも見えるところまで動かす。前の理由がまた出ただけでは動かさない', async () => {
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
    const picker = (value: string) => (
      <ImagePicker
        label="ロゴ"
        purpose="lp"
        uploads={cutUploads}
        value={value}
        onChange={vi.fn()}
        onUpload={vi.fn()}
      />
    );
    const { rerender } = render(picker('image-1.png'));
    const input = screen.getByLabelText('ロゴをアップロード');
    fireEvent.change(input, { target: { files: [fileOf(100 * MB + 1)] } });
    expect(scroll).toHaveBeenCalledTimes(1);
    fireEvent.change(input, { target: { files: [fileOf(10, 'application/pdf')] } });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'JPEG・PNG・WebP・AVIF の画像を選んでください',
    );
    expect(scroll).toHaveBeenCalledTimes(2);
    rerender(picker('image-2.png'));
    expect(screen.queryByRole('alert')).toBeNull();
    rerender(picker('image-1.png'));
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(scroll).toHaveBeenCalledTimes(2);
  });

  it('送るのに失敗したら文言を出して、選んでいる画像は変えない', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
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
    expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' });
    expect(scroll.mock.contexts[0]).toBe(screen.getByRole('alert'));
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

  describe('背景を透明にする（image-cutout.md）', () => {
    const names = () =>
      screen
        .getAllByRole('button')
        .map((b) => b.textContent)
        .slice(1);
    it('R1: 渡していない欄・画像を選んでいない欄には出さない', () => {
      const { rerender } = render(<Picker />);
      expect(names()).toEqual([]);
      rerender(
        <ImagePicker
          label="ロゴ"
          purpose="lp"
          uploads={cutUploads}
          value={null}
          onChange={vi.fn()}
          onUpload={vi.fn()}
          onCutOut={vi.fn()}
        />,
      );
      expect(names()).toEqual([]);
    });

    it('R2・R5: できた画像を選び、囲まれた所も元の画像から作り直せて、元の画像に戻せる', async () => {
      const onCutOut = vi
        .fn<CutOut>()
        .mockResolvedValueOnce(image(3))
        .mockResolvedValueOnce(image(4));
      render(<Picker onCutOut={onCutOut} />);
      const select = screen.getByLabelText('ロゴ');
      expect(names()).toEqual(['背景を透明にする']);
      await userEvent.click(screen.getByRole('button', { name: '背景を透明にする' }));
      expect(onCutOut).toHaveBeenLastCalledWith('image-1.png', false);
      expect(select).toHaveValue('image-3.png');
      expect(names()).toEqual(['元の画像に戻す', '囲まれた所も透明にする']);
      await userEvent.click(screen.getByRole('button', { name: '囲まれた所も透明にする' }));
      expect(onCutOut).toHaveBeenLastCalledWith('image-1.png', true);
      expect(select).toHaveValue('image-4.png');
      expect(names()).toEqual(['元の画像に戻す']);
      await userEvent.click(screen.getByRole('button', { name: '元の画像に戻す' }));
      expect(select).toHaveValue('image-1.png');
      expect(names()).toEqual(['背景を透明にする']);
    });

    it('R5: 欄で別の画像を選んだら「背景を透明にする」に戻る', async () => {
      render(<Picker onCutOut={vi.fn(async () => image(3))} />);
      await userEvent.click(screen.getByRole('button', { name: '背景を透明にする' }));
      await userEvent.selectOptions(screen.getByLabelText('ロゴ'), 'image-2.png');
      expect(names()).toEqual(['背景を透明にする']);
    });

    it('決定 11: 透明にした画像を選び直すと、それぞれの元の画像に戻せる', async () => {
      const onCutOut = vi
        .fn<CutOut>()
        .mockResolvedValueOnce(image(3))
        .mockResolvedValueOnce(image(4));
      render(<Picker onCutOut={onCutOut} />);
      const select = screen.getByLabelText('ロゴ');
      await userEvent.click(screen.getByRole('button', { name: '背景を透明にする' }));
      await userEvent.click(screen.getByRole('button', { name: '囲まれた所も透明にする' }));
      await userEvent.selectOptions(select, 'image-3.png');
      expect(names()).toEqual(['元の画像に戻す', '囲まれた所も透明にする']);
      await userEvent.selectOptions(select, 'image-4.png');
      expect(names()).toEqual(['元の画像に戻す']);
      await userEvent.selectOptions(select, 'image-3.png');
      await userEvent.click(screen.getByRole('button', { name: '元の画像に戻す' }));
      expect(select).toHaveValue('image-1.png');
    });

    it('R7: できなければ理由を出し、画像は変えない。別の画像を選ぶと理由を消す', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const onCutOut = vi
        .fn<CutOut>()
        .mockResolvedValueOnce(image(3))
        .mockRejectedValue(new Error('この画像の背景は、すでに透明です'));
      render(<Picker onCutOut={onCutOut} />);
      await userEvent.click(screen.getByRole('button', { name: '背景を透明にする' }));
      await userEvent.click(screen.getByRole('button', { name: '囲まれた所も透明にする' }));
      expect(screen.getByRole('alert')).toHaveTextContent('この画像の背景は、すでに透明です');
      expect(screen.getByLabelText('ロゴ')).toHaveValue('image-3.png');
      expect(names()).toEqual(['元の画像に戻す', '囲まれた所も透明にする']);
      await userEvent.selectOptions(screen.getByLabelText('ロゴ'), 'image-2.png');
      expect(screen.queryByRole('alert')).toBeNull();
      await userEvent.selectOptions(screen.getByLabelText('ロゴ'), 'image-3.png');
      expect(screen.queryByRole('alert')).toBeNull();
    });
  });
});
