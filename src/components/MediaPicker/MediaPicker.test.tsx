import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { iconOf } from '../../../test/iconOf';
import type { UploadedMedia } from '../../lib/projects/types';
import { MediaPicker } from './MediaPicker';

const media: UploadedMedia[] = [
  { file: 'video-1.mp4', kind: 'video', bytes: 100, seconds: 12.4 },
  { file: 'audio-1.mp3', kind: 'audio', bytes: 100, seconds: 3 },
  { file: 'video-2.mp4', kind: 'video', bytes: 100, seconds: 59.6 },
];

const MB = 1024 * 1024;
const fileOf = (size: number, type: string, name: string) => {
  const file = new File(['x'], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
};

describe('MediaPicker', () => {
  it('選択欄に下向きの印を出す（editor-look.md の R2）', () => {
    render(
      <MediaPicker
        label="欄"
        kind="video"
        media={[]}
        value={undefined}
        onChange={vi.fn()}
        onUpload={vi.fn()}
      />,
    );
    expect(iconOf(screen.getByLabelText('欄').parentElement as HTMLElement)).toBe('chevron-down');
  });

  it('アップロード済みのうち、同じ種類だけを長さつきで選べる', async () => {
    const onChange = vi.fn();
    render(
      <MediaPicker
        label="動画"
        kind="video"
        media={media}
        value="video-1.mp4"
        onChange={onChange}
        onUpload={vi.fn()}
      />,
    );
    const select = screen.getByLabelText('動画');
    expect([...select.querySelectorAll('option')].map((o) => [o.value, o.textContent])).toEqual([
      ['video-1.mp4', 'video-1.mp4（12 秒）'],
      ['video-2.mp4', 'video-2.mp4（60 秒）'],
    ]);
    expect(select).toHaveValue('video-1.mp4');
    await userEvent.selectOptions(select, 'video-2.mp4');
    expect(onChange).toHaveBeenLastCalledWith('video-2.mp4');
  });

  it('無くてもよい欄（声）は「なし」を選べ、選ぶと undefined を渡す', async () => {
    const onChange = vi.fn();
    render(
      <MediaPicker
        label="声"
        kind="audio"
        media={media}
        value="audio-1.mp3"
        optional
        onChange={onChange}
        onUpload={vi.fn()}
      />,
    );
    const select = screen.getByLabelText('声');
    expect([...select.querySelectorAll('option')].map((o) => o.textContent)).toEqual([
      'なし',
      'audio-1.mp3（3 秒）',
    ]);
    await userEvent.selectOptions(select, '');
    expect(onChange).toHaveBeenLastCalledWith(undefined);
  });

  it('選んでいるものが無い必須の欄は「選んでください」を出す', () => {
    render(
      <MediaPicker
        label="動画"
        kind="video"
        media={[]}
        value=""
        onChange={vi.fn()}
        onUpload={vi.fn()}
      />,
    );
    expect(screen.getByRole('option', { name: '選んでください' })).toBeInTheDocument();
  });

  it('新しくアップロードすると、保存したものを選ぶ。送っている間はボタンを押せない', async () => {
    const onChange = vi.fn();
    let finish = (_: UploadedMedia) => {};
    const onUpload = vi.fn(
      () =>
        new Promise<UploadedMedia>((resolve) => {
          finish = resolve;
        }),
    );
    render(
      <MediaPicker
        label="動画"
        kind="video"
        media={media}
        value="video-1.mp4"
        onChange={onChange}
        onUpload={onUpload}
      />,
    );
    const input = screen.getByLabelText('動画をアップロード');
    expect(input).toHaveAttribute('accept', 'video/mp4');
    const file = fileOf(5 * MB, 'video/mp4', 'a.mp4');
    fireEvent.change(input, { target: { files: [file] } });
    expect(onUpload).toHaveBeenCalledWith(file, 'video');
    expect(await screen.findByRole('button', { name: 'アップロード中…' })).toBeDisabled();
    finish({ file: 'video-3.mp4', kind: 'video', bytes: 5 * MB, seconds: 10 });
    const upload = await screen.findByRole('button', { name: '新しくアップロード' });
    expect(iconOf(upload)).toBe('upload');
    expect(onChange).toHaveBeenLastCalledWith('video-3.mp4');
  });

  it('大きすぎる・種類の違うファイルは送らずに理由を出す', () => {
    const onUpload = vi.fn();
    render(
      <MediaPicker
        label="声"
        kind="audio"
        media={media}
        value={undefined}
        optional
        onChange={vi.fn()}
        onUpload={onUpload}
      />,
    );
    const input = screen.getByLabelText('声をアップロード');
    fireEvent.change(input, { target: { files: [fileOf(6 * MB, 'audio/mpeg', 'a.mp3')] } });
    expect(screen.getByRole('alert')).toHaveTextContent(
      '声は MP3 の 5 MB 以下・60 秒以下にしてください',
    );
    fireEvent.change(input, { target: { files: [fileOf(1, 'video/mp4', 'a.mp4')] } });
    expect(screen.getByRole('alert')).toHaveTextContent('声は MP3');
    fireEvent.change(input, { target: { files: [] } });
    expect(onUpload).not.toHaveBeenCalled();
  });

  it('サーバーが断ったら、その理由を出して選び直せる', async () => {
    const onChange = vi.fn();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onUpload = vi
      .fn()
      .mockRejectedValueOnce(new Error('動画は 60 秒以下にしてください'))
      .mockRejectedValueOnce('x');
    render(
      <MediaPicker
        label="動画"
        kind="video"
        media={media}
        value="video-1.mp4"
        onChange={onChange}
        onUpload={onUpload}
      />,
    );
    const input = screen.getByLabelText('動画をアップロード');
    fireEvent.change(input, { target: { files: [fileOf(1, 'video/mp4', 'a.mp4')] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('動画は 60 秒以下にしてください');
    fireEvent.change(input, { target: { files: [fileOf(1, '', 'a.mp4')] } });
    expect(await screen.findByText('動画は MP4 の 50 MB 以下にしてください')).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledTimes(2);
  });

  it('「新しくアップロード」でファイルを選ぶ欄を開く', async () => {
    render(
      <MediaPicker
        label="動画"
        kind="video"
        media={media}
        value="video-1.mp4"
        onChange={vi.fn()}
        onUpload={vi.fn()}
      />,
    );
    const input = screen.getByLabelText('動画をアップロード') as HTMLInputElement;
    const click = vi.spyOn(input, 'click');
    await userEvent.click(screen.getByRole('button', { name: '新しくアップロード' }));
    expect(click).toHaveBeenCalled();
  });
});
