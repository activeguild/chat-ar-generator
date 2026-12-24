import { ChevronDown } from 'lucide-react';
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';
import styles from './FoldGroup.module.scss';

type Folds = { opened: ReadonlySet<string>; setOpen: (title: string, open: boolean) => void };

const FoldsContext = createContext<Folds | null>(null);

/** 開いた欄を覚える。別の物を選んで欄が作り直されても開いたままにするため、編集画面の外側に 1 つ置く */
export function FoldProvider({ children }: { children: ReactNode }) {
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const setOpen = (title: string, open: boolean) =>
    setOpened((now) => {
      const next = new Set(now);
      if (open) next.add(title);
      else next.delete(title);
      return next;
    });
  return <FoldsContext value={{ opened, setOpen }}>{children}</FoldsContext>;
}

type Props = {
  title: string;
  /** 中の項目に誤りがあるか。ある間は、理由が隠れないように開いたままにする */
  invalid?: boolean;
  children: ReactNode;
};

/** 右の設定の、開閉するまとまり（docs/specs/editor-look.md） */
export function FoldGroup({ title, invalid = false, children }: Props) {
  const folds = useContext(FoldsContext);
  if (folds === null) throw new Error('FoldGroup は FoldProvider の中で使ってください');
  const { opened, setOpen } = folds;
  // 直した瞬間に閉じて、打っている欄が消えないようにする
  // biome-ignore lint/correctness/useExhaustiveDependencies: 誤りが出たときにだけ開く（setOpen は毎回作り直される）
  useEffect(() => {
    if (invalid) setOpen(title, true);
  }, [invalid, title]);
  const open = invalid || opened.has(title);
  return (
    <fieldset className={styles.group} aria-label={title}>
      <button
        type="button"
        className={styles.head}
        aria-expanded={open}
        aria-disabled={invalid || undefined}
        onKeyDown={(e) => {
          if (e.repeat && e.key === 'Enter') e.preventDefault();
        }}
        onClick={() => {
          if (!invalid) setOpen(title, !open);
        }}
      >
        {title}
        <ChevronDown className={styles.mark} size={18} aria-hidden="true" />
      </button>
      {open && <div className={styles.fields}>{children}</div>}
    </fieldset>
  );
}
