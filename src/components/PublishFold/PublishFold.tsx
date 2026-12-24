import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import styles from './PublishFold.module.scss';

type Props = { icon: LucideIcon; title: string; children: ReactNode };

/** 横の欄の「公開する」の中の、作る物ごとの開閉する欄 */
export function PublishFold({ icon: Icon, title, children }: Props) {
  return (
    <details className={styles.box}>
      <summary className={styles.summary}>
        <Icon className={styles.icon} size={18} aria-hidden="true" />
        {title}
      </summary>
      {children}
    </details>
  );
}
