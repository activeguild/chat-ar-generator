import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { iconOf } from '../../../test/iconOf';
import { PhonePanel } from './PhonePanel';

const share = {
  status: 'ready' as const,
  url: 'https://192.168.1.2:3000/ar/p1/',
  qr: 'data:image/png;base64,AA',
  secure: true,
};
const nothingToOpen = () => {
  expect(screen.queryByRole('img')).toBeNull();
  expect(screen.queryByRole('link')).toBeNull();
  expect(screen.queryByRole('button')).toBeNull();
};

describe('PhonePanel', () => {
  it('スマホで開く URL と QR を出す。HTTPS なら注意は出さない', () => {
    render(<PhonePanel share={share} />);
    expect(screen.getByRole('img', { name: 'スマホで開く QR コード' })).toHaveAttribute(
      'src',
      share.qr,
    );
    const link = screen.getByRole('link', { name: share.url });
    expect(link).toHaveAttribute('href', share.url);
    expect(link).toHaveAttribute('target', '_blank');
    expect(screen.queryByText(/pnpm dev:https/)).toBeNull();
  });

  it('HTTP なら HTTPS で起動するよう案内する', () => {
    render(<PhonePanel share={{ ...share, secure: false }} />);
    const note = screen.getByText('pnpm dev:https').closest('p');
    expect(note).toHaveTextContent(
      'スマホのカメラとセンサーを使うには pnpm dev:https で起動してください',
    );
  });

  it('LAN に公開できていなければ、理由だけを出す', () => {
    render(<PhonePanel share={{ status: 'unavailable', reason: '3001 番を使えませんでした' }} />);
    expect(
      screen.getByText('生成ページを LAN に公開できていません（3001 番を使えませんでした）'),
    ).toHaveClass('note');
    nothingToOpen();
  });

  it('LAN のサーバーが起動中なら、準備中とだけ出す', () => {
    render(<PhonePanel share={{ status: 'starting' }} />);
    expect(screen.getByText('生成ページを LAN に公開する準備をしています')).toHaveClass('note');
    nothingToOpen();
  });

  describe('URL をコピー（R8・決定 220）', () => {
    const writeText = vi.fn<(text: string) => Promise<void>>();
    const setClipboard = (value: unknown) =>
      Object.defineProperty(navigator, 'clipboard', { value, configurable: true });
    beforeEach(() => {
      writeText.mockReset();
      setClipboard({ writeText });
      vi.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => {
      setClipboard(undefined);
      // タイマーの関数の監視を、偽のタイマーを戻す前に外す（後で外すと偽の setTimeout が残り、後のテストが止まる）
      vi.restoreAllMocks();
      vi.useRealTimers();
    });
    const copyButton = () => screen.getByRole('button', { name: /URL をコピー|コピーしました/ });
    const click = async () => {
      await act(async () => {
        fireEvent.click(copyButton());
      });
    };

    it('押すと URL をクリップボードに書き、2 秒だけ「コピーしました」にする', async () => {
      vi.useFakeTimers();
      writeText.mockResolvedValue(undefined);
      render(<PhonePanel share={share} />);
      expect(copyButton()).toHaveAccessibleName('URL をコピー');
      expect(iconOf(copyButton())).toBe('link');
      expect(screen.queryByText('コピーしました')).toBeNull();
      await click();
      expect(writeText).toHaveBeenCalledWith(share.url);
      expect(copyButton()).toHaveAccessibleName('コピーしました');
      expect(iconOf(copyButton())).toBe('check');
      expect(screen.getByText('コピーしました')).toBeVisible();
      act(() => vi.advanceTimersByTime(1999));
      expect(copyButton()).toHaveAccessibleName('コピーしました');
      expect(iconOf(copyButton())).toBe('check');
      expect(screen.getByText('コピーしました')).toBeVisible();
      act(() => vi.advanceTimersByTime(1));
      expect(copyButton()).toHaveAccessibleName('URL をコピー');
      expect(iconOf(copyButton())).toBe('link');
      expect(screen.queryByText('コピーしました')).toBeNull();
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('コピーしました の間に閉じても、残ったタイマーで更新しない', async () => {
      vi.useFakeTimers();
      writeText.mockResolvedValue(undefined);
      const set = vi.spyOn(globalThis, 'setTimeout');
      const clear = vi.spyOn(globalThis, 'clearTimeout');
      const { unmount } = render(<PhonePanel share={share} />);
      await click();
      const index = set.mock.calls.findIndex((call) => call[1] === 2000);
      const timer = set.mock.results[index]?.value;
      expect(timer).toBeDefined();
      expect(clear).not.toHaveBeenCalledWith(timer);
      unmount();
      expect(clear).toHaveBeenCalledWith(timer);
    });

    it('書けなかったら案内を出して原因をログに出し、次にコピーできたら消す', async () => {
      const cause = new Error('NotAllowedError');
      writeText.mockRejectedValueOnce(cause).mockResolvedValueOnce(undefined);
      render(<PhonePanel share={share} />);
      await click();
      expect(screen.getByRole('alert')).toHaveTextContent(
        'コピーできませんでした。URL を選んでコピーしてください',
      );
      expect(console.error).toHaveBeenCalledWith(cause);
      expect(copyButton()).toBeEnabled();
      expect(copyButton()).toHaveAccessibleName('URL をコピー');
      expect(iconOf(copyButton())).toBe('link');
      expect(screen.queryByText('コピーしました')).toBeNull();
      await click();
      expect(screen.queryByRole('alert')).toBeNull();
      expect(copyButton()).toHaveAccessibleName('コピーしました');
      expect(iconOf(copyButton())).toBe('check');
      expect(screen.getByText('コピーしました')).toBeVisible();
    });

    it('クリップボードが使えないブラウザでも同じ案内を出す', async () => {
      setClipboard(undefined);
      render(<PhonePanel share={share} />);
      await click();
      expect(screen.getByRole('alert')).toHaveTextContent(
        'コピーできませんでした。URL を選んでコピーしてください',
      );
      expect(console.error).toHaveBeenCalledWith(expect.any(Error));
    });
  });
});
