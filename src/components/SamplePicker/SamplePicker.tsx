import { ChevronDown, type LucideIcon } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Button } from '../Button/Button';
import { SelectField } from '../EditFields/EditFields';
import { ignoreHeldEnter, useFold } from '../FoldGroup/FoldGroup';
import { Entrance, Motion, SampleChoices } from '../SampleChoices/SampleChoices';
import styles from './SamplePicker.module.scss';

/** 閉じると列が動く。すぐに閉じると、ダブルクリックの 2 回目が、動いてきた別のボタン（「部品を足す」や一覧の「削除」）に当たる */
const DOUBLE_CLICK_MS = 400;

/** 見本の絵の無いもの（icon）は、選択欄からだけ選べる。選んでいる間は、絵の場所に印を出す */
type Option<T extends string> = { value: T; label: string } & (
  | { image: string }
  /** 物の揺れ方の値。その揺れ方で動く印を見本にする */
  | { motion: string }
  /** 物の登場のしかた（前置きの付いた値）。その動きで登場をくり返す印を見本にする */
  | { entrance: string }
  | { icon: LucideIcon }
);

type Props<T extends string> = {
  label: string;
  value: T;
  options: readonly Option<T>[];
  /** 格子の上に、いつも出しておく断り。選んだ値で出し入れすると、見本の位置が動いて隣に当たる */
  note: string;
  /** 見本を押したら閉じる。選んだ後に、すぐ下のボタンで決める欄に使う（開いたままだと、ボタンが格子の下で遠くなる） */
  closesOnPick?: boolean;
  /** separate なら、続けて選んでも「元に戻す」の別の 1 回分にする */
  onChange: (value: T, separate?: boolean) => void;
};

/** 名前の選択欄と、その下で開く見本の絵の格子の、どちらからでも選べる欄（docs/specs/editor-shape-picker.md） */
export function SamplePicker<T extends string>({
  label,
  value,
  options,
  note,
  closesOnPick = false,
  onChange,
}: Props<T>) {
  const samples = `${label}の見本`;
  const [open, setOpen] = useFold(samples);
  const toggle = useRef<HTMLButtonElement>(null);
  const closing = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(closing.current), []);
  /** 最後の click がキーボードによるものか（待たずに閉じる。待つ間に Tab で隣の見本へ移るため） */
  const byKey = useRef(false);
  const close = () => {
    setOpen(false);
    // 押した見本が消えても、フォーカスを画面の先頭に戻さない
    toggle.current?.focus();
  };
  const current = options.find((option) => option.value === value) as Option<T>;
  return (
    <div
      className={styles.picker}
      data-picker
      onClickCapture={({ detail }) => {
        byKey.current = detail === 0;
      }}
    >
      <SelectField
        label={label}
        value={value}
        options={options}
        onChange={(next) => onChange(next)}
      />
      <Button
        ref={toggle}
        variant="soft"
        className={styles.toggle}
        aria-expanded={open}
        onKeyDown={ignoreHeldEnter}
        onClick={() => {
          window.clearTimeout(closing.current);
          setOpen(!open);
        }}
      >
        {'image' in current && (
          <img
            // 読めずに隠した後で別の絵に替わったら、また出す
            key={current.image}
            className={styles.current}
            src={current.image}
            alt=""
            // alt が空でも、読めない画像には壊れた印が出る
            onError={({ currentTarget }) => {
              currentTarget.hidden = true;
            }}
          />
        )}
        {'motion' in current && (
          <span className={`${styles.current} ${styles.moving}`}>
            <Motion motion={current.motion} />
          </span>
        )}
        {'entrance' in current && (
          <span className={`${styles.current} ${styles.moving}`}>
            <Entrance entrance={current.entrance} />
          </span>
        )}
        {'icon' in current && (
          <span className={`${styles.current} ${styles.icon}`} aria-hidden="true">
            <current.icon size={18} />
          </span>
        )}
        <span className={styles.text}>{open ? '見本を閉じる' : '見本から選ぶ'}</span>
        <ChevronDown className={styles.mark} size={18} aria-hidden="true" />
      </Button>
      {open && (
        <>
          <p className={styles.note}>{note}</p>
          <SampleChoices
            label={samples}
            narrow
            options={options.filter((option) => !('icon' in option))}
            multiple={false}
            value={[value]}
            setValue={([next]) => {
              if (next !== value) onChange(next as T, true);
              if (!closesOnPick) return;
              window.clearTimeout(closing.current);
              if (byKey.current) close();
              else closing.current = window.setTimeout(close, DOUBLE_CLICK_MS);
            }}
          />
        </>
      )}
    </div>
  );
}
