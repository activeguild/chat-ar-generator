import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { OpenFolds } from '../../../test/OpenFolds';
import type { Ar360Config } from '../../lib/ar360/config';
import { AlignOthers } from './AlignOthers';

const show = (config: Ar360Config, hasError = (_: string) => false) => {
  const onChange = vi.fn();
  render(
    <OpenFolds>
      <AlignOthers config={config} index={1} hasError={hasError} onChange={onChange} />
    </OpenFolds>,
  );
  return onChange;
};
const count = (n: number): Ar360Config => ({
  ...editConfig,
  objects: editConfig.objects.slice(0, n),
});

describe('AlignOthers', () => {
  it('8 つの項目のボタンと、何が変わるかの説明を出す（個別に指定）', () => {
    show({ ...editConfig, layout: { type: 'manual' } });
    const group = screen.getByRole('group', { name: 'ほかの物にもそろえる' });
    expect([...group.querySelectorAll('button[aria-pressed]')].map((b) => b.textContent)).toEqual([
      '形',
      '色',
      '光らせる',
      '高さ',
      '周りを回る',
      '揺れ方',
      '向き',
      '大きさ',
    ]);
    expect(group).toHaveTextContent(
      '押した項目が、ほかの 3 個にも入ります。場所・ラベル・はずれは変わりません',
    );
  });

  it('型の並べ方では「高さ」を出さない', () => {
    show(editConfig);
    expect(screen.getAllByRole('button', { name: /をそろえる$/ })).toHaveLength(7);
    expect(screen.queryByRole('button', { name: '高さをそろえる' })).toBeNull();
  });

  it('押した項目を、ほかの物に入れた設定を渡す', async () => {
    const onChange = show(editConfig);
    await userEvent.click(screen.getByRole('button', { name: '大きさをそろえる' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({
      ...editConfig,
      objects: editConfig.objects.map((o) => ({ ...o, scale: 2 })),
    });
  });

  it('そろっている項目は押された状態にし、押せるまま（フォーカスを失わない）にする', () => {
    show(editConfig);
    const aligned = screen.getByRole('button', { name: '揺れ方をそろえる' });
    expect(aligned).toHaveAttribute('aria-pressed', 'true');
    expect(aligned).toBeEnabled();
    expect(screen.getByRole('button', { name: '大きさをそろえる' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('そろっている印が消えて行が減っても、上の見本がずれないように高さを残す（editor-motion-picker.md の R3）', () => {
    const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(256);
    const aligned = (config: Ar360Config, index = 1) => (
      <OpenFolds>
        <AlignOthers config={config} index={index} hasError={() => false} onChange={vi.fn()} />
      </OpenFolds>
    );
    const { rerender } = render(aligned(editConfig));
    const box = screen
      .getByRole('button', { name: '揺れ方をそろえる' })
      .closest('[style*="min-height"]') as HTMLElement;
    height.mockReturnValue(212);
    const bouncing = editConfig.objects.map((o, i) =>
      i === 1 ? { ...o, motion: 'bounce' as const } : o,
    );
    rerender(aligned({ ...editConfig, objects: bouncing }));
    expect(screen.getByRole('button', { name: '揺れ方をそろえる' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(box).toHaveStyle({ minHeight: '256px' });
    rerender(aligned({ ...editConfig, objects: bouncing }, 2));
    expect(box).toHaveStyle({ minHeight: '212px' });
  });

  it('誤りのある項目だけを押せなくする', () => {
    show(editConfig, (field) => field === 'color');
    expect(screen.getByRole('button', { name: '色をそろえる' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '形をそろえる' })).toBeEnabled();
  });

  it('物が 1 つなら出さず、2 つなら出す', () => {
    show(count(1));
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
    show(count(2));
    expect(screen.getByRole('group')).toHaveTextContent('ほかの 1 個にも入ります');
  });
});
