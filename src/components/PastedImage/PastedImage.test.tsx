import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PastedImage } from './PastedImage';

const first = new File(['1'], 'first.png', { type: 'image/png' });
const second = new File(['2'], 'second.png', { type: 'image/png' });

describe('PastedImage', () => {
  beforeEach(() => {
    URL.createObjectURL = vi.fn((file: File) => `blob:${file.name}`) as typeof URL.createObjectURL;
    URL.revokeObjectURL = vi.fn();
  });

  it('貼り付けた画像を見せ、入れ替わったら新しい画像にして、前の URL を手放す', () => {
    const props = { disabled: false, sending: false, onSend: vi.fn(), onCancel: vi.fn() };
    const { rerender, unmount } = render(<PastedImage file={first} {...props} />);
    const image = screen.getByRole('img', { name: '貼り付けた画像の見本' });
    expect(image).toHaveAttribute('src', 'blob:first.png');
    rerender(<PastedImage file={second} {...props} />);
    expect(image).toHaveAttribute('src', 'blob:second.png');
    expect(URL.revokeObjectURL).toHaveBeenLastCalledWith('blob:first.png');
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenLastCalledWith('blob:second.png');
  });

  it('「この画像を送る」「やめる」を押すと、それぞれを知らせる', async () => {
    const onSend = vi.fn();
    const onCancel = vi.fn();
    render(
      <PastedImage
        file={first}
        disabled={false}
        sending={false}
        onSend={onSend}
        onCancel={onCancel}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'この画像を送る' }));
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'やめる' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('返答を待つ間は送れないが、やめることはできる', () => {
    render(
      <PastedImage file={first} disabled sending={false} onSend={vi.fn()} onCancel={vi.fn()} />,
    );
    expect(screen.getByRole('button', { name: 'この画像を送る' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'やめる' })).toBeEnabled();
  });

  it('この画像を送っている間は、やめることもできない', () => {
    render(<PastedImage file={first} disabled sending onSend={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'やめる' })).toBeDisabled();
  });
});
