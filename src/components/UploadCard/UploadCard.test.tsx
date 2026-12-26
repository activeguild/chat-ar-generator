import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Question } from '../../lib/projects/types';
import { UploadCard } from './UploadCard';

const question: Question = {
  id: 'toolu_1',
  text: 'LP に載せるロゴを選んでください',
  options: [{ label: '画像を使わない', value: 'skip' }],
  multiple: false,
  allowText: false,
  image: true,
};

function setup(disabled = false, card: Question = question) {
  const onFile = vi.fn();
  const onSkip = vi.fn();
  render(<UploadCard question={card} disabled={disabled} onFile={onFile} onSkip={onSkip} />);
  return { onFile, onSkip };
}

describe('UploadCard', () => {
  it('依頼の文と「画像を選ぶ」「画像を使わない」を出す', () => {
    setup();
    const card = screen.getByRole('region', { name: '画像の依頼' });
    expect(card).toHaveTextContent('LP に載せるロゴを選んでください');
    expect(screen.getByRole('button', { name: '画像を選ぶ' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '画像を使わない' })).toBeEnabled();
    expect(screen.getByLabelText('依頼された画像')).toHaveAttribute(
      'accept',
      'image/jpeg,image/png,image/webp,image/avif',
    );
  });

  it.each([
    ['画像（用途なし）', undefined, true],
    ['360 度背景', 'background', true],
    ['かざす画像', 'target', true],
    ['動画', 'video', false],
    ['声', 'audio', false],
  ] as const)('大きな画像は縮めると書いておく（%s）', (_, purpose, shown) => {
    setup(false, { ...question, purpose });
    expect(screen.queryAllByText('大きな画像は、使える大きさに自動で縮めます')).toHaveLength(
      shown ? 1 : 0,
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
    expect(screen.getByRole('region', { name: '画像の依頼' })).toHaveAttribute('aria-busy', 'true');
  });

  it('動画・声のカードは、選ぶもの・使わない答え・選べるファイルを用途に合わせる', () => {
    setup(false, { ...question, text: '流す動画を選んでください', purpose: 'video' });
    expect(screen.getByRole('region', { name: '動画の依頼' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '動画を選ぶ' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '動画を使わない' })).toBeEnabled();
    expect(screen.getByLabelText('依頼された動画')).toHaveAttribute('accept', 'video/mp4');
  });

  it('声のカード', () => {
    setup(false, { ...question, purpose: 'audio' });
    expect(screen.getByRole('region', { name: '声の依頼' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '声を選ぶ' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '声を使わない' })).toBeEnabled();
    expect(screen.getByLabelText('依頼された声')).toHaveAttribute('accept', 'audio/mpeg,audio/mp3');
  });

  it('かざす画像のカードは画像として選び、「画像を使わない」は出さない（かざす画像は欠かせない）', () => {
    setup(false, { ...question, purpose: 'target', options: [] });
    expect(screen.getByRole('button', { name: '画像を選ぶ' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: '画像を使わない' })).toBeNull();
    expect(screen.getByLabelText('依頼された画像')).toHaveAttribute(
      'accept',
      'image/jpeg,image/png,image/webp,image/avif',
    );
  });
});
