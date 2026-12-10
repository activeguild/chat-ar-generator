'use client';

import Image from 'next/image';
import { useState } from 'react';
import styles from './Mascot.module.scss';

export type MascotExpression = 'normal' | 'thinking' | 'wink';

type Props = { expression: MascotExpression; className?: string };

/** チャットで AI の話し手として出すマスコット。話し手は位置で分かるので、読み上げない装飾にする */
export function Mascot({ expression, className }: Props) {
  // 読めなかった表情。表情が変わったら新しい画像を読み直す
  const [failed, setFailed] = useState<MascotExpression | null>(null);
  const classNames = [styles.mascot, className].filter(Boolean).join(' ');
  if (failed === expression) {
    // Chrome は大きさを指定した img が読めないと、alt="" でも壊れた画像の印を描く。同じ大きさの空きに置き換える
    return <span className={classNames} aria-hidden="true" data-expression={expression} />;
  }
  return (
    <Image
      className={classNames}
      src={`/mascot/${expression}.png`}
      alt=""
      width={72}
      height={72}
      // 小さな固定の画像で、変換するほどの効果がない（public の PNG をそのまま配る）
      unoptimized
      // 待ち状態の表示は出たときに表情が見えていてほしいので、遅延読み込みにしない
      loading="eager"
      data-expression={expression}
      onError={() => setFailed(expression)}
    />
  );
}
