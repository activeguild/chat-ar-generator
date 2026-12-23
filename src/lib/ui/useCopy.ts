import { useEffect, useState } from 'react';

// 「コピーしました」を出しておく時間（ar360-chat-generator.md の決定 220）
const COPIED_MS = 2000;

async function writeClipboard(text: string) {
  // http で開いた画面など、クリップボードの API が無いブラウザがある
  if (navigator.clipboard === undefined) throw new Error('クリップボードを使えません');
  await navigator.clipboard.writeText(text);
}

/** 文字をコピーし、できたか・できなかったかをボタンと案内に出すための状態を持つ */
export function useCopy() {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  useEffect(() => {
    if (copyState !== 'copied') return;
    const timer = setTimeout(() => setCopyState('idle'), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copyState]);
  const copy = async (text: string) => {
    try {
      await writeClipboard(text);
      setCopyState('copied');
    } catch (error) {
      console.error(error);
      setCopyState('failed');
    }
  };
  return { copyState, copy };
}
