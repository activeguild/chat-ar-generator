'use client';

import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import styles from './KeepHeight.module.scss';

type Props = {
  /** 直している物。変わったら、残した高さを捨てる */
  resetKey: string;
  children: ReactNode;
};

/**
 * スクロールする列の末尾に置き、中身が消えても、いちばん高かったときの高さを残す。
 * 列が縮むと、下までスクロールしているときにブラウザが位置を詰め、続けて押す選択肢が指の下からずれるため
 */
export function KeepHeight({ resetKey, children }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [kept, setKept] = useState({ resetKey, height: 0 });
  const height = kept.resetKey === resetKey ? kept.height : 0;
  useLayoutEffect(() => {
    const now = box.current?.offsetHeight ?? 0;
    if (kept.resetKey !== resetKey || now > height) setKept({ resetKey, height: now });
  });
  const shown = children !== null || height > 0;
  // 端末の回転や、列にスクロールバーが出たときは折り返しが変わるので、残した高さを捨てて測り直す
  useEffect(() => {
    if (!shown || typeof ResizeObserver === 'undefined') return;
    const target = box.current as HTMLDivElement;
    let width = target.offsetWidth;
    const observer = new ResizeObserver(() => {
      if (target.offsetWidth === width) {
        // 中身が自分の状態だけで高くなったとき（画像を断った理由など）は、ここが描き直されない
        const now = target.offsetHeight;
        setKept((before) => (now > before.height ? { ...before, height: now } : before));
        return;
      }
      width = target.offsetWidth;
      setKept((before) => ({ ...before, height: 0 }));
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [shown]);
  if (!shown) return null;
  return (
    <div ref={box} className={styles.box} style={{ minHeight: height }}>
      {children}
    </div>
  );
}
