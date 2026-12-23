import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useZipDownload } from './useZipDownload';

// 保存・失敗・閉じたときの動きは PreviewPanel.test.tsx と ShareCard.test.tsx で見る
describe('useZipDownload', () => {
  const createObjectURL = vi.fn(() => 'blob:zip');
  beforeEach(() => {
    createObjectURL.mockClear();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
  });

  it('受け取り終えたのと同時に取り消されたら、保存しない', async () => {
    const { result } = renderHook(() => useZipDownload());
    let finish: (blob: Blob) => void = () => {};
    let running: Promise<void> = Promise.resolve();
    act(() => {
      running = result.current.download(
        'a.zip',
        () => new Promise((resolve) => (finish = resolve)),
      );
    });
    expect(result.current.downloading).toBe(true);
    await act(async () => {
      finish(new Blob(['zip']));
      result.current.cancelDownload();
      await running;
    });
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(result.current.downloading).toBe(false);
    expect(result.current.downloadError).toBeNull();
  });
});
