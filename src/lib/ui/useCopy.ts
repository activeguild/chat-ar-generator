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
  // 続けてコピーしたときに 2 秒を数え直せるよう、毎回新しい値にする
  const [last, setLast] = useState<{ state: 'idle' | 'copied' | 'failed' }>({ state: 'idle' });
  useEffect(() => {
    if (last.state !== 'copied') return;
    const timer = setTimeout(() => setLast({ state: 'idle' }), COPIED_MS);
    return () => clearTimeout(timer);
  }, [last]);
  const copy = async (text: string) => {
    try {
      await writeClipboard(text);
      setLast({ state: 'copied' });
    } catch (error) {
      console.error(error);
      setLast({ state: 'failed' });
    }
  };
  return { copyState: last.state, copy };
}
