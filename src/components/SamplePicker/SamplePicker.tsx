import { ChevronDown, type LucideIcon } from 'lucide-react';
import { Button } from '../Button/Button';
import { SelectField } from '../EditFields/EditFields';
import { ignoreHeldEnter, useFold } from '../FoldGroup/FoldGroup';
import {
  Entrance,
  FoundLight,
  LpAccent,
  Motion,
  SampleChoices,
  Tap,
} from '../SampleChoices/SampleChoices';
import styles from './SamplePicker.module.scss';

/** 見本の絵の無いもの（icon）は、選択欄からだけ選べる。選んでいる間は、絵の場所に印を出す */
type Option<T extends string> = { value: T; label: string } & (
  | { image: string }
  /** 物の揺れ方の値。その揺れ方で動く印を見本にする */
  | { motion: string }
  /** 物の登場のしかた（前置きの付いた値）。その動きで登場をくり返す印を見本にする */
  | { entrance: string }
  /** LP の見出しの飾りか開始ボタンの動き（前置きの付いた値） */
  | { accent: string }
  /** 物を押したときの演出の値。粒が弾ける（tapFalls なら上から降る）のをくり返す印を見本にする */
  | { tap: string; tapFalls: boolean }
  /** 画像を見つけたときの光の値。かざす画像の面に光が出るのをくり返す見本にする */
  | { foundLight: string }
  /** 絵にするものが無い（模様の「なし」など）。格子では文だけ、いまのものの所では白い面にする */
  | { blank: true }
  | { icon: LucideIcon }
);

type Props<T extends string> = {
  label: string;
  value: T;
  options: readonly Option<T>[];
  /** 格子の上に、いつも出しておく断り。選んだ値で出し入れすると、見本の位置が動いて隣に当たる */
  note: string;
  /** separate なら、続けて選んでも「元に戻す」の別の 1 回分にする */
  onChange: (value: T, separate?: boolean) => void;
};

/** 名前の選択欄と、その下で開く見本の絵の格子の、どちらからでも選べる欄（docs/specs/editor-shape-picker.md） */
export function SamplePicker<T extends string>({
  label,
  value,
  options,
  note,
  onChange,
}: Props<T>) {
  const samples = `${label}の見本`;
  const [open, setOpen] = useFold(samples);
  const current = options.find((option) => option.value === value) as Option<T>;
  return (
    <div className={styles.picker} data-picker>
      <SelectField
        label={label}
        value={value}
        options={options}
        onChange={(next) => onChange(next)}
      />
      <Button
        variant="soft"
        className={styles.toggle}
        aria-expanded={open}
        onKeyDown={ignoreHeldEnter}
        onClick={() => setOpen(!open)}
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
        {'tap' in current && (
          <span className={`${styles.current} ${styles.moving}`}>
            <Tap tap={current.tap} falls={current.tapFalls} />
          </span>
        )}
        {'foundLight' in current && (
          <span className={`${styles.current} ${styles.moving}`}>
            <FoundLight light={current.foundLight} />
          </span>
        )}
        {'accent' in current && (
          <span className={styles.current}>
            <LpAccent accent={current.accent} />
          </span>
        )}
        {'blank' in current && (
          <span className={`${styles.current} ${styles.blank}`} aria-hidden="true" />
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
            }}
          />
        </>
      )}
    </div>
  );
}
