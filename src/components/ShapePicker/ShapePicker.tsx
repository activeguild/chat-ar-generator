import { ChevronDown } from 'lucide-react';
import { shapeSampleImage } from '../../lib/ar/shapeSamples';
import { type Ar360Config, OBJECT_SHAPES } from '../../lib/ar360/config';
import { Button } from '../Button/Button';
import { SelectField } from '../EditFields/EditFields';
import { ignoreHeldEnter, useFold } from '../FoldGroup/FoldGroup';
import { SampleChoices } from '../SampleChoices/SampleChoices';
import { SHAPE_NAMES } from '../SceneHierarchy/SceneHierarchy';
import styles from './ShapePicker.module.scss';

type Shape = Ar360Config['objects'][number]['shape'];

type Props = {
  value: Shape;
  /** separate なら、続けて選んでも「元に戻す」の別の 1 回分にする */
  onChange: (shape: Shape, separate?: boolean) => void;
};

const SHAPES = OBJECT_SHAPES.map((value) => ({ value, label: SHAPE_NAMES[value] }));
const SAMPLES = SHAPES.map((shape) => ({ ...shape, image: shapeSampleImage(shape.value) }));

/** 物の形を、名前の選択欄か、見本の絵から選ぶ（docs/specs/editor-shape-picker.md） */
export function ShapePicker({ value, onChange }: Props) {
  const [open, setOpen] = useFold('形の見本');
  return (
    <div className={styles.picker}>
      <SelectField
        label="形"
        value={value}
        options={SHAPES}
        onChange={(shape) => onChange(shape)}
      />
      <Button
        variant="soft"
        className={styles.toggle}
        aria-expanded={open}
        onKeyDown={ignoreHeldEnter}
        onClick={() => setOpen(!open)}
      >
        <img className={styles.current} src={shapeSampleImage(value)} alt="" />
        <span className={styles.text}>{open ? '見本を閉じる' : '見本から選ぶ'}</span>
        <ChevronDown className={styles.mark} size={18} aria-hidden="true" />
      </Button>
      {open && (
        <>
          <p className={styles.note}>見本の色は例です。いまの色のまま、形だけが変わります</p>
          <SampleChoices
            label="形の見本"
            className={styles.samples}
            options={SAMPLES}
            multiple={false}
            value={[value]}
            setValue={([shape]) => {
              if (shape !== value) onChange(shape as Shape, true);
            }}
          />
        </>
      )}
    </div>
  );
}
