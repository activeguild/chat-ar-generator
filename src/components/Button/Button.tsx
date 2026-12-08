import type { ComponentProps } from 'react';
import { Icon, type IconName } from '../Icon/Icon';
import styles from './Button.module.scss';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';

type Props = ComponentProps<'button'> & {
  variant?: ButtonVariant;
  icon?: IconName;
};

// 子が無く icon だけのときは正方形のアイコンボタンになる。名前は aria-label と title で必ず付ける
export function Button({
  variant = 'primary',
  type = 'button',
  icon,
  className,
  children,
  ...rest
}: Props) {
  const iconOnly = icon !== undefined && children === undefined;
  const classNames = [styles.button, styles[variant], iconOnly && styles.iconOnly, className]
    .filter(Boolean)
    .join(' ');
  return (
    <button type={type} className={classNames} {...rest}>
      {icon !== undefined && <Icon name={icon} />}
      {children}
    </button>
  );
}
