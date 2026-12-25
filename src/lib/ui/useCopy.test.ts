import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCopy } from './useCopy';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('useCopy', () => {
  it('コピーできたら 2 秒だけ copied になる', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const { result } = renderHook(() => useCopy());
    expect(result.current.copyState).toBe('idle');
    await act(() => result.current.copy('abc'));
    expect(writeText).toHaveBeenCalledExactlyOnceWith('abc');
    expect(result.current.copyState).toBe('copied');
    act(() => vi.advanceTimersByTime(1999));
    expect(result.current.copyState).toBe('copied');
    act(() => vi.advanceTimersByTime(1));
    expect(result.current.copyState).toBe('idle');
  });

  it('出ている間にもう一度コピーしたら、そこから 2 秒出す', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
    const { result } = renderHook(() => useCopy());
    await act(() => result.current.copy('abc'));
    act(() => vi.advanceTimersByTime(1500));
    await act(() => result.current.copy('abc'));
    act(() => vi.advanceTimersByTime(1999));
    expect(result.current.copyState).toBe('copied');
    act(() => vi.advanceTimersByTime(1));
    expect(result.current.copyState).toBe('idle');
  });

  it('クリップボードの無いブラウザ・断られたときは failed になり、残る', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('navigator', {});
    const { result } = renderHook(() => useCopy());
    await act(() => result.current.copy('abc'));
    expect(result.current.copyState).toBe('failed');
    expect(log).toHaveBeenLastCalledWith(new Error('クリップボードを使えません'));
    const denied = new Error('denied');
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(denied) } });
    await act(() => result.current.copy('abc'));
    expect(log).toHaveBeenLastCalledWith(denied);
    act(() => vi.advanceTimersByTime(5000));
    expect(result.current.copyState).toBe('failed');
  });

  it('終わる前にもう一度コピーしたら、後の結果だけを出す', async () => {
    let finish: () => void = () => {};
    const writeText = vi
      .fn()
      .mockReturnValueOnce(
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
      )
      .mockRejectedValueOnce(new Error('denied'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const { result } = renderHook(() => useCopy());
    let first = Promise.resolve();
    act(() => {
      first = result.current.copy('前');
    });
    expect(result.current.copyState).toBe('idle');
    await act(() => result.current.copy('後'));
    expect(result.current.copyState).toBe('failed');
    await act(() => {
      finish();
      return first;
    });
    expect(result.current.copyState).toBe('failed');
  });
});
