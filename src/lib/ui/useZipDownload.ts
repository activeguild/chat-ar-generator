import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, NETWORK_ERROR } from '../api/projects';

function releaseUrl(saved: { current: string | null }) {
  if (saved.current !== null) URL.revokeObjectURL(saved.current);
  saved.current = null;
}

/** ZIP を受け取って保存し、待っている・失敗したことをボタンと案内に出すための状態を持つ */
export function useZipDownload() {
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  // ブラウザは保存を後から始めるので、URL はすぐには捨てない（次のダウンロードか、閉じたときに捨てる）
  const savedUrl = useRef<string | null>(null);
  useEffect(
    () => () => {
      abort.current?.abort();
      releaseUrl(savedUrl);
    },
    [],
  );

  const download = async (name: string, load: (signal: AbortSignal) => Promise<Blob>) => {
    const controller = new AbortController();
    abort.current = controller;
    setDownloading(true);
    setDownloadError(null);
    try {
      const blob = await load(controller.signal);
      // 受け取り終えた後に取り消されることもある
      if (controller.signal.aborted) return;
      releaseUrl(savedUrl);
      savedUrl.current = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = savedUrl.current;
      link.download = name;
      link.click();
    } catch (error) {
      if (controller.signal.aborted) return;
      console.error(error);
      setDownloadError(error instanceof ApiError ? error.message : NETWORK_ERROR);
    }
    setDownloading(false);
  };

  /** 途中のダウンロードを止め、誤りの文も消す */
  const cancelDownload = useCallback(() => {
    abort.current?.abort();
    setDownloading(false);
    setDownloadError(null);
  }, []);

  return { downloading, downloadError, download, cancelDownload };
}
