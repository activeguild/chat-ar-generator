import type { ButtonHTMLAttributes } from 'react';
import styles from './Button.module.scss';

export type ButtonVariant = 'primary' | 'secondary';

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
};

export function Button({ variant = 'primary', type = 'button', className, ...rest }: Props) {
  const classNames = [styles.button, styles[variant], className].filter(Boolean).join(' ');
  return <button type={type} className={classNames} {...rest} />;
}
