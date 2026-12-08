import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Question } from '../../lib/projects/types';
import { ImageCard } from './ImageCard';

const question: Question = {
  id: 'toolu_1',
  text: 'LP に載せるロゴを選んでください',
  options: [{ label: '画像を使わない', value: 'skip' }],
  multiple: false,
  allowText: false,
  image: true,
};

function setup(disabled = false) {
  const onFile = vi.fn();
  const onSkip = vi.fn();
  render(<ImageCard question={question} disabled={disabled} onFile={onFile} onSkip={onSkip} />);
  return { onFile, onSkip };
}

describe('ImageCard', () => {
  it('依頼の文と「画像を選ぶ」「画像を使わない」を出す', () => {
    setup();
    const card = screen.getByRole('region', { name: 'Claude からの画像の依頼' });
    expect(card).toHaveTextContent('LP に載せるロゴを選んでください');
    expect(screen.getByRole('button', { name: '画像を選ぶ' })).toBeEnabled();
    expect(
      screen.getByRole('button', { name: '画像を選ぶ' }).querySelector('svg[aria-hidden="true"]'),
    ).not.toBeNull();
    expect(screen.getByRole('button', { name: '画像を使わない' }).querySelector('svg')).toBeNull();
    expect(screen.getByRole('button', { name: '画像を使わない' })).toBeEnabled();
    expect(screen.getByLabelText('依頼された画像')).toHaveAttribute(
      'accept',
      'image/jpeg,image/png',
    );
  });

  it('「画像を選ぶ」でファイルを選ぶと渡し、選択を空に戻す', async () => {
    const { onFile } = setup();
    const input = screen.getByLabelText('依頼された画像');
    const click = vi.spyOn(input, 'click');
    await userEvent.click(screen.getByRole('button', { name: '画像を選ぶ' }));
    expect(click).toHaveBeenCalled();
    const file = new File(['png'], 'logo.png', { type: 'image/png' });
    await userEvent.upload(input, file);
    expect(onFile).toHaveBeenCalledWith(file);
    expect(input).toHaveValue('');
  });

  it('ファイルを選ばずに閉じたら何も渡さない', () => {
    const { onFile } = setup();
    screen.getByLabelText('依頼された画像').dispatchEvent(new Event('change', { bubbles: true }));
    expect(onFile).not.toHaveBeenCalled();
  });

  it('「画像を使わない」を押すと知らせる', async () => {
    const { onSkip } = setup();
    await userEvent.click(screen.getByRole('button', { name: '画像を使わない' }));
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it('返答待ちのあいだは押せない', () => {
    setup(true);
    expect(screen.getByRole('button', { name: '画像を選ぶ' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '画像を使わない' })).toBeDisabled();
    expect(screen.getByRole('region', { name: 'Claude からの画像の依頼' })).toHaveAttribute(
      'aria-busy',
      'true',
    );
  });
});
