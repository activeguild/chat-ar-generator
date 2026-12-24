import { ChevronDown } from 'lucide-react';
import { shapeSampleImage } from '../../lib/ar/shapeSamples';
import { type Ar360Config, OBJECT_SHAPES } from '../../lib/ar360/config';
import { SelectField } from '../EditFields/EditFields';
import { ignoreHeldEnter, useFold } from '../FoldGroup/FoldGroup';
import { SHAPE_NAMES } from '../SceneHierarchy/SceneHierarchy';
import styles from './ShapePicker.module.scss';

type Shape = Ar360Config['objects'][number]['shape'];

type Props = {
  value: Shape;
  /** separate なら、続けて選んでも「元に戻す」の別の 1 回分にする */
  onChange: (shape: Shape, separate?: boolean) => void;
};

/** 物の形を、名前の選択欄か、見本の絵から選ぶ（docs/specs/editor-shape-picker.md） */
export function ShapePicker({ value, onChange }: Props) {
  const [open, setOpen] = useFold('形の見本');
  return (
    <div className={styles.picker}>
      <SelectField
        label="形"
        value={value}
        options={OBJECT_SHAPES.map((s) => ({ value: s, label: SHAPE_NAMES[s] }))}
        onChange={(shape) => onChange(shape)}
      />
      <button
        type="button"
        className={styles.toggle}
        aria-expanded={open}
        onKeyDown={ignoreHeldEnter}
        onClick={() => setOpen(!open)}
      >
        <img className={styles.current} src={shapeSampleImage(value)} alt="" />
        <span className={styles.text}>{open ? '見本を閉じる' : '見本から選ぶ'}</span>
        <ChevronDown className={styles.mark} size={18} aria-hidden="true" />
      </button>
      {open && (
        <>
          <p className={styles.note}>見本の色は例です。いまの色のまま、形だけが変わります</p>
          <ul className={styles.list} aria-label="形の見本">
            {OBJECT_SHAPES.map((shape) => (
              <li key={shape}>
                <button
                  type="button"
                  className={styles.shape}
                  aria-pressed={shape === value}
                  onClick={() => {
                    if (shape !== value) onChange(shape, true);
                  }}
                >
                  <img
                    className={styles.sample}
                    src={shapeSampleImage(shape)}
                    alt=""
                    loading="lazy"
                  />
                  <span>{SHAPE_NAMES[shape]}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
