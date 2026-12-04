import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchHealth } from '../../lib/api/health';
import type { HealthResponse } from '../../lib/health';
import { HealthStatus } from './HealthStatus';

vi.mock('../../lib/api/health');

const fetchHealthMock = vi.mocked(fetchHealth);

const healthy: HealthResponse = { status: 'ok', environment: 'stg', version: '516a86e' };

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function row(label: string) {
  const term = await screen.findByText(label);
  const container = term.parentElement;
  if (!container) throw new Error(`row not found: ${label}`);
  return within(container);
}

describe('HealthStatus', () => {
  beforeEach(() => {
    fetchHealthMock.mockReset();
  });

  it('読み込み中はメッセージを出し、再読み込みボタンを無効にする', async () => {
    const pending = deferred<HealthResponse>();
    fetchHealthMock.mockReturnValue(pending.promise);

    render(<HealthStatus />);

    expect(screen.getByText('読み込み中…')).toHaveClass('message', { exact: true });
    expect(screen.getByRole('button', { name: '再読み込み' })).toBeDisabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText('環境')).not.toBeInTheDocument();

    pending.resolve(healthy);
    await screen.findByText('環境');
  });

  it('取得できたら環境名とバージョンを表示し、ボタンを有効に戻す', async () => {
    fetchHealthMock.mockResolvedValue(healthy);

    render(<HealthStatus />);

    expect((await row('環境')).getByText('stg')).toHaveClass('value', { exact: true });
    expect((await row('バージョン')).getByText('516a86e')).toBeInTheDocument();
    expect(screen.getByText('環境')).toHaveClass('label', { exact: true });
    expect(screen.getByText('環境').parentElement).toHaveClass('item', { exact: true });
    expect(screen.getByText('環境').parentElement?.parentElement).toHaveClass('list', {
      exact: true,
    });
    expect(screen.queryByText('読み込み中…')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '再読み込み' })).toBeEnabled();
  });

  it('取得に失敗したらエラーを表示してログに残し、ボタンを有効に戻す', async () => {
    const failure = new Error('boom');
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    fetchHealthMock.mockRejectedValue(failure);

    render(<HealthStatus />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('状態を取得できませんでした');
    expect(alert).toHaveClass('error', { exact: true });
    expect(consoleError).toHaveBeenCalledWith(failure);
    expect(screen.queryByText('読み込み中…')).not.toBeInTheDocument();
    expect(screen.queryByText('環境')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '再読み込み' })).toBeEnabled();
  });

  it('再読み込みで取り直し、失敗表示から復帰する', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    fetchHealthMock.mockRejectedValueOnce(new Error('boom'));
    const second = deferred<HealthResponse>();
    fetchHealthMock.mockReturnValueOnce(second.promise);

    render(<HealthStatus />);
    await screen.findByRole('alert');

    await userEvent.click(screen.getByRole('button', { name: '再読み込み' }));

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('読み込み中…')).toBeInTheDocument();
    expect(fetchHealthMock).toHaveBeenCalledTimes(2);

    second.resolve(healthy);
    expect((await row('環境')).getByText('stg')).toBeInTheDocument();
  });

  it('アンマウント時に通信を中断し、中断による失敗は表示もログもしない', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const pending = deferred<HealthResponse>();
    fetchHealthMock.mockReturnValue(pending.promise);

    const { unmount } = render(<HealthStatus />);
    const signal = fetchHealthMock.mock.calls[0]?.[0];
    expect(signal?.aborted).toBe(false);

    unmount();
    expect(signal?.aborted).toBe(true);

    pending.reject(new DOMException('aborted', 'AbortError'));
    await pending.promise.catch(() => {});
    await Promise.resolve();

    expect(consoleError).not.toHaveBeenCalled();
  });

  it('再読み込みすると前の通信を中断し、新しい通信は中断しない', async () => {
    fetchHealthMock.mockResolvedValueOnce(healthy);
    const second = deferred<HealthResponse>();
    fetchHealthMock.mockReturnValueOnce(second.promise);

    render(<HealthStatus />);
    await screen.findByText('環境');
    await userEvent.click(screen.getByRole('button', { name: '再読み込み' }));

    expect(fetchHealthMock.mock.calls[0]?.[0]?.aborted).toBe(true);
    expect(fetchHealthMock.mock.calls[1]?.[0]?.aborted).toBe(false);

    second.resolve(healthy);
    await screen.findByText('環境');
  });
});
