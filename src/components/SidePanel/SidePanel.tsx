import { X } from 'lucide-react';
import type { ReactNode, Ref } from 'react';
import { IconButton } from '../IconButton/IconButton';
import styles from './SidePanel.module.scss';

type Props<Name extends string> = {
  id: string;
  open: Name | null;
  contents: Record<Name, { title: string; body: ReactNode }>;
  panelRef: Ref<HTMLElement>;
  closeRef: Ref<HTMLButtonElement>;
  onClose: () => void;
  /** 上に編集画面を重ねている間は操作させない */
  inert?: boolean;
};

/** たまに使うものをしまう、画面の右の欄（docs/specs/create-screen-look.md）。useSidePanel と一緒に使う */
export function SidePanel<Name extends string>({
  id,
  open,
  contents,
  panelRef,
  closeRef,
  onClose,
  inert,
}: Props<Name>) {
  const title = open === null ? undefined : contents[open].title;
  return (
    <section
      ref={panelRef}
      id={id}
      className={styles.panel}
      aria-label={title}
      hidden={open === null}
      inert={inert}
    >
      <header className={styles.header}>
        <h2 className={styles.title}>{title}</h2>
        <IconButton ref={closeRef} icon={X} label="閉じる" variant="ghost" onClick={onClose} />
      </header>
      {/* 閉じても、入れた URL・作った画像・進んでいるダウンロードを残すため、外さずに隠す */}
      {(Object.keys(contents) as Name[]).map((name) => (
        <div key={name} className={styles.body} hidden={open !== name}>
          {contents[name].body}
        </div>
      ))}
    </section>
  );
}
