import Image from 'next/image';
import styles from './Mascot.module.scss';

export type MascotExpression = 'normal' | 'thinking' | 'wink';

type Props = { expression: MascotExpression; className?: string };

/** チャットで AI の話し手として出すマスコット。話し手は位置で分かるので、読み上げない装飾にする */
export function Mascot({ expression, className }: Props) {
  const classNames = [styles.mascot, className].filter(Boolean).join(' ');
  return (
    <Image
      className={classNames}
      src={`/mascot/${expression}.png`}
      alt=""
      width={72}
      height={72}
      // 小さな固定の画像で、変換するほどの効果がない（public の PNG をそのまま配る）
      unoptimized
      data-expression={expression}
    />
  );
}
