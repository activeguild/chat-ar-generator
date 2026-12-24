import type { ComponentProps } from 'react';
import styles from './Button.module.scss';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'soft' | 'compact';

type Look = { variant?: ButtonVariant };

const classNamesOf = (variant: ButtonVariant, className?: string) =>
  [styles.button, styles[variant], className].filter(Boolean).join(' ');

export function Button({
  variant = 'primary',
  type = 'button',
  className,
  ...rest
}: ComponentProps<'button'> & Look) {
  return <button type={type} className={classNamesOf(variant, className)} {...rest} />;
}

/** 保存など、行き先やファイルのあるもの。見た目は Button と同じ */
export function ButtonLink({
  variant = 'primary',
  className,
  children,
  ...rest
}: ComponentProps<'a'> & Look) {
  return (
    <a className={classNamesOf(variant, className)} {...rest}>
      {children}
    </a>
  );
}
