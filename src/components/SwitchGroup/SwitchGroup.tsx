import type { LucideIcon } from 'lucide-react';
import styles from './SwitchGroup.module.scss';

type Props<T extends string> = {
  /** 何の切り替えか（読み上げに使う） */
  label: string;
  options: readonly { value: T; label: string; Icon: LucideIcon; title?: string }[];
  value: T;
  onChange: (value: T) => void;
  /** 名前を出さず、読み上げと吹き出しにだけ使う */
  iconOnly?: boolean;
  disabled?: boolean;
};

/** どれか 1 つを選ぶ、横に並んだ切り替え */
export function SwitchGroup<T extends string>({
  label,
  options,
  value,
  onChange,
  iconOnly = false,
  disabled,
}: Props<T>) {
  return (
    <fieldset className={styles.group} aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className={styles.option}
          aria-pressed={value === o.value}
          aria-label={iconOnly ? o.label : undefined}
          title={o.title ?? (iconOnly ? o.label : undefined)}
          disabled={disabled}
          onClick={() => onChange(o.value)}
        >
          <o.Icon size={18} aria-hidden="true" />
          {!iconOnly && o.label}
        </button>
      ))}
    </fieldset>
  );
}
