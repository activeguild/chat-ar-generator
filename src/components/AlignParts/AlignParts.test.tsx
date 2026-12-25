import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { itConfig } from '../../../test/imageTrackingConfig';
import { OpenFolds } from '../../../test/OpenFolds';
import type { ImageTrackingConfig, ImageTrackingPart } from '../../lib/imageTracking/config';
import { AlignParts } from './AlignParts';

const at = { x: 0, y: 0, z: 0, size: 0.5, tilt: 90, appear: 'fade' } as const;
const box: ImageTrackingPart = { type: 'shape', shape: 'box', color: '#FF0000', spin: true, ...at };
const ball: ImageTrackingPart = { ...box, shape: 'sphere', size: 0.8 };
const text: ImageTrackingPart = { type: 'text', text: '新発売', color: '#14213D', ...at };
const voice: ImageTrackingPart = { type: 'narration', file: 'audio-1.mp3', ...at };
const withParts = (...parts: ImageTrackingPart[]): ImageTrackingConfig => ({ ...itConfig, parts });

const show = (config: ImageTrackingConfig, hasError = (_: string) => false) => {
  const onChange = vi.fn();
  render(
    <OpenFolds>
      <AlignParts config={config} index={0} hasError={hasError} onChange={onChange} />
    </OpenFolds>,
  );
  return onChange;
};
const names = () =>
  screen.getAllByRole('button', { name: /をそろえる$/ }).map((b) => b.textContent);

describe('AlignParts', () => {
  it('同じ種類に入る段と、種類を問わず入る段に分けて出す', () => {
    show(withParts(box, ball, text));
    const group = screen.getByRole('group', { name: 'ほかの部品にもそろえる' });
    expect(group).toHaveTextContent('同じ種類（3D の形）のほかの 1 個に形色自転する幅');
    expect(group).toHaveTextContent(
      '種類を問わず、ほかの部品に浮かせる高さ登場の仕方待ち時間中心の周りを回る出た後の動き',
    );
    expect(group).toHaveTextContent(
      '場所（X・Y）・文字・画像・リンクは変わりません。その設定の無い部品はそのままです',
    );
  });

  it('同じ種類がほかに無ければ、その段を見出しごと出さない', () => {
    show(withParts(text, box));
    expect(screen.queryByText(/^同じ種類/)).toBeNull();
    expect(names()).toEqual([
      '浮かせる高さ',
      '登場の仕方',
      '待ち時間',
      '中心の周りを回る',
      '出た後の動き',
    ]);
  });

  it('そろえられる部品がほかに無ければ、欄ごと出さない', () => {
    show(withParts(box, voice));
    expect(screen.queryByRole('group')).toBeNull();
  });

  it('押した項目を、ほかの部品に入れた設定を渡す', async () => {
    const config = withParts(box, ball, text);
    const onChange = show(config);
    await userEvent.click(screen.getByRole('button', { name: '幅をそろえる' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(withParts(box, { ...ball, size: 0.5 }, text));
  });

  it('そろっている項目は押された状態にする', () => {
    show(withParts(box, ball));
    expect(screen.getByRole('button', { name: '色をそろえる' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: '幅をそろえる' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('誤りのある項目だけを押せなくする（色は、文字の色の誤りでも）', () => {
    show(withParts(box, ball), (key) => key === 'textColor');
    expect(screen.getByRole('button', { name: '色をそろえる' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '幅をそろえる' })).toBeEnabled();
  });
});
