import { GripVertical, type LucideIcon } from 'lucide-react';
import type { ComponentProps, MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import styles from './EditorRow.module.scss';

export type RowAction = {
  /** 行が替わっても同じボタンだと分かる名前（label は番号が入って変わることがある） */
  id: string;
  icon: LucideIcon;
  label: string;
  title?: string;
  disabled: boolean;
  onClick: () => void;
};

type Props = {
  name: string;
  icon?: LucideIcon;
  selected: boolean;
  onSelect: () => void;
  /** 選んでいる間だけ行の中に出すボタン */
  actions?: RowAction[];
  /** 並べ替えられる一覧の、行に付ける props（useDragOrder の row） */
  drag?: ComponentProps<'li'>;
};

/** 編集画面の左の一覧の 1 行（docs/specs/editor-look.md） */
export function EditorRow({ name, icon: Icon, selected, onSelect, actions = [], drag }: Props) {
  const run = (event: MouseEvent<HTMLElement>, { id, onClick }: RowAction) => {
    const list = event.currentTarget.closest('ul, ol') as HTMLElement;
    // 押したボタンは行ごと消えることがある。続けて押せるよう、先に描き直して新しい行へフォーカスを移す
    flushSync(onClick);
    const next =
      list.querySelector<HTMLElement>(`[data-action="${id}"]:enabled`) ??
      list.querySelector<HTMLElement>('[aria-pressed="true"]');
    next?.focus();
  };
  return (
    <li className={selected ? `${styles.row} ${styles.selected}` : styles.row} {...drag}>
      {drag !== undefined && (
        <span className={styles.grip} title="ドラッグして並べ替え" aria-hidden="true">
          <GripVertical size={16} aria-hidden="true" />
        </span>
      )}
      <button type="button" className={styles.item} aria-pressed={selected} onClick={onSelect}>
        {Icon !== undefined && <Icon className={styles.mark} size={18} aria-hidden="true" />}
        <span className={styles.name}>{name}</span>
      </button>
      {selected && actions.length > 0 && (
        <span className={styles.actions}>
          {actions.map((action) => (
            <button
              key={action.id}
              type="button"
              className={styles.action}
              data-action={action.id}
              aria-label={action.label}
              title={action.title ?? action.label}
              disabled={action.disabled}
              onClick={(event) => run(event, action)}
            >
              <action.icon size={18} aria-hidden="true" />
            </button>
          ))}
        </span>
      )}
    </li>
  );
}
