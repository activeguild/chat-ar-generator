import type { LucideIcon } from 'lucide-react';
import type { ComponentProps } from 'react';
import styles from './IconButton.module.scss';

type Props = Omit<ComponentProps<'button'>, 'children' | 'aria-label'> & {
  icon: LucideIcon;
  /** 操作の名前。読み上げと、重ねたときの吹き出しに出す（吹き出しだけ変えるときは title を渡す） */
  label: string;
  /** plain は白い地に枠線、primary は塗り、ghost は枠も地も無い（白い面の見出しの行など） */
  variant?: 'plain' | 'primary' | 'ghost';
};

/** 形で伝わる操作の、アイコンだけのボタン（docs/specs/icon-buttons.md） */
export function IconButton({
  icon: Icon,
  label,
  title = label,
  variant = 'plain',
  type = 'button',
  className,
  ...rest
}: Props) {
  const classNames = [styles.button, styles[variant], className].filter(Boolean).join(' ');
  return (
    <button type={type} className={classNames} aria-label={label} title={title} {...rest}>
      <Icon className={styles.icon} aria-hidden="true" />
    </button>
  );
}
