import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { iconOf } from '../../../test/iconOf';
import { VersionHistory } from './VersionHistory';

const versions = [
  { version: 3, savedAt: '2026-12-23T03:00:00.000Z', label: '3D を手で編集しました' },
  { version: 2, savedAt: '2026-12-23T02:00:00.000Z', label: 'もっと明るく' },
  { version: 1, savedAt: '2026-12-23T01:00:00.000Z', label: '夜の森' },
];
const when = (iso: string) =>
  new Date(iso).toLocaleString('ja-JP', { dateStyle: 'medium', timeStyle: 'short' });

const setup = (props: Partial<Parameters<typeof VersionHistory>[0]> = {}) => {
  const onRestore = vi.fn();
  render(
    <VersionHistory
      versions={versions}
      current={3}
      disabled={false}
      restoring={false}
      error={null}
      onRestore={onRestore}
      {...props}
    />,
  );
  return onRestore;
};

describe('VersionHistory', () => {
  it('見出しの文字の前にアイコンを添える', () => {
    setup();
    expect(iconOf(screen.getByText('前の内容に戻す'))).toBe('rotate-ccw-clock');
  });

  it('閉じた欄に、受け取った順で番号・日時・きっかけの発言を並べ、いまの版にはボタンを出さない', async () => {
    setup();
    expect(screen.getByText('前の内容に戻す').closest('details')).not.toHaveAttribute('open');
    await userEvent.click(screen.getByText('前の内容に戻す'));
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(3);
    versions.forEach((v, i) => {
      const item = items[i] as HTMLElement;
      expect(item).toHaveTextContent(`バージョン ${v.version}`);
      expect(item).toHaveTextContent(when(v.savedAt));
      expect(item).toHaveTextContent(v.label);
    });
    const current = within(items[0] as HTMLElement);
    expect(current.getByText('いまの内容')).toBeInTheDocument();
    expect(current.queryByRole('button')).toBeNull();
    expect(within(items[1] as HTMLElement).queryByText('いまの内容')).toBeNull();
  });

  it('前の作りで書き出した版には、戻すと変わる所を出す（いまの版には出さない）', () => {
    setup({ versions: versions.map((v) => ({ ...v, note: `変わる ${v.version}` })) });
    expect(screen.getAllByText(/^戻すと変わる所: /).map((p) => p.textContent)).toEqual([
      '戻すと変わる所: 変わる 2',
      '戻すと変わる所: 変わる 1',
    ]);
  });

  it('「戻す」で、その版の番号を渡す', async () => {
    const onRestore = setup();
    await userEvent.click(screen.getByText('前の内容に戻す'));
    await userEvent.click(screen.getByRole('button', { name: 'バージョン 2 に戻す' }));
    expect(onRestore).toHaveBeenCalledExactlyOnceWith(2);
  });

  it('返答待ちなどの間は押せない', async () => {
    setup({ disabled: true });
    await userEvent.click(screen.getByText('前の内容に戻す'));
    for (const button of screen.getAllByRole('button')) expect(button).toBeDisabled();
  });

  it('戻している間の文と、戻せなかった理由を欄の中に出す。残りが 1 つになっても理由は出す', () => {
    setup({ restoring: true });
    expect(screen.getByText('戻しています…')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    cleanup();
    setup({ error: '戻せません' });
    expect(screen.queryByText('戻しています…')).toBeNull();
    const reason = screen.getByText('戻せません');
    expect(reason).toHaveAttribute('role', 'alert');
    expect(reason.closest('details')).not.toBeNull();
    cleanup();
    setup({ versions: [], error: '戻せません' });
    expect(screen.getByRole('alert')).toHaveTextContent('戻せません');
  });

  it('残っている版が 2 つ無ければ出さない', () => {
    setup({ versions: versions.slice(2), current: 1 });
    expect(screen.queryByText('前の内容に戻す')).toBeNull();
  });
});
