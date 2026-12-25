import { useEffect, useRef, useState } from 'react';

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
  // 1 つの状態を 2 つのボタンで分け合うと、前のコピーの結果が、次に押したほうの結果に見える
  const latest = useRef(0);
  const copy = async (text: string) => {
    latest.current += 1;
    const request = latest.current;
    const settle = (state: 'copied' | 'failed') => {
      if (request === latest.current) setLast({ state });
    };
    setLast({ state: 'idle' });
    try {
      await writeClipboard(text);
      settle('copied');
    } catch (error) {
      console.error(error);
      settle('failed');
    }
  };
  return { copyState: last.state, copy };
}
