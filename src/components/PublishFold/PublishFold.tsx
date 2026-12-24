import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import styles from './PublishFold.module.scss';

type Props = {
  icon: LucideIcon;
  title: string;
  /** 閉じていても気づいてほしい、確かめる所の数など */
  badge?: string;
  children: ReactNode;
};

/** 横の欄の「公開する」の中の、作る物・確かめる物ごとの開閉する欄 */
export function PublishFold({ icon: Icon, title, badge, children }: Props) {
  return (
    <details className={styles.box}>
      <summary className={styles.summary}>
        <Icon className={styles.icon} size={18} aria-hidden="true" />
        {title}
        {badge !== undefined && <span className={styles.badge}>{badge}</span>}
      </summary>
      {children}
    </details>
  );
}
