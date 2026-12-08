import Image from 'next/image';
import type { ReactNode } from 'react';
import styles from './BotMessage.module.scss';

/** キャラクターの表情。考えています…の間だけ thinking にする */
export type BotMood = 'normal' | 'thinking';

const AVATAR_SIZE = 32;

/** Bot の発言の左にキャラクターのアイコンを付ける。アイコンは装飾で、内容は隣の文が伝えるので読み上げない */
export function BotMessage({ mood = 'normal', children }: { mood?: BotMood; children: ReactNode }) {
  return (
    <div className={styles.row}>
      {/* 160px の小さな PNG なので、縮小・変換をせずにそのまま配る */}
      <Image
        unoptimized
        className={styles.avatar}
        src={`/character/${mood}.png`}
        alt=""
        width={AVATAR_SIZE}
        height={AVATAR_SIZE}
      />
      <div className={styles.content}>{children}</div>
    </div>
  );
}
