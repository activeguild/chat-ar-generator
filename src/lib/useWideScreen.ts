import { useSyncExternalStore } from 'react';

/** 編集画面を使える幅（他の画面の切り替えと同じ 768px） */
export const WIDE_QUERY = '(min-width: 768px)';

// matchMedia の無い環境（古いブラウザ）では幅で絞らない
const media = () =>
  typeof window.matchMedia === 'function' ? window.matchMedia(WIDE_QUERY) : null;

function subscribe(onChange: () => void): () => void {
  const query = media();
  query?.addEventListener('change', onChange);
  return () => query?.removeEventListener('change', onChange);
}

/** ブラウザの幅が 768px 以上か。幅が変わると描き直す */
export function useWideScreen(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => media()?.matches ?? true,
    () => true,
  );
}
