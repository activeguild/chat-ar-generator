import type { ReactNode } from 'react';
import styles from './BotMessage.module.scss';

/** キャラクターの表情。考えています…の間だけ thinking にする */
export type BotMood = 'normal' | 'thinking';

/** Bot の発言の左にキャラクターのアイコンを付ける。アイコンは装飾で、内容は隣の文が伝えるので読み上げない */
export function BotMessage({ mood = 'normal', children }: { mood?: BotMood; children: ReactNode }) {
  return (
    <div className={styles.row}>
      {/* 背景画像にする: 大きさの決まった <img> は、読めないと alt="" でも壊れた画像のマークが描かれる */}
      <span className={`${styles.avatar} ${styles[mood]}`} aria-hidden="true" />
      <div className={styles.content}>{children}</div>
    </div>
  );
}
