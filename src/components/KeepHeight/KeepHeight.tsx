'use client';

import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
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
  if (children === null && height === 0) return null;
  return (
    <div ref={box} className={styles.box} style={{ minHeight: height }}>
      {children}
    </div>
  );
}
