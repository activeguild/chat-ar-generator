import { shapeSampleImage } from '../../lib/ar/shapeSamples';
import { type Ar360Config, OBJECT_SHAPES } from '../../lib/ar360/config';
import { SHAPE_NAMES } from '../../lib/ar360/shapeNames';
import { SamplePicker } from '../SamplePicker/SamplePicker';

type Shape = Ar360Config['objects'][number]['shape'];

type Props = {
  value: Shape;
  /** separate なら、続けて選んでも「元に戻す」の別の 1 回分にする */
  onChange: (shape: Shape, separate?: boolean) => void;
};

const SHAPES = OBJECT_SHAPES.map((value) => ({
  value,
  label: SHAPE_NAMES[value],
  image: shapeSampleImage(value),
}));

/** 物の形を、名前の選択欄か、見本の絵から選ぶ（docs/specs/editor-shape-picker.md） */
export function ShapePicker({ value, onChange }: Props) {
  return (
    <SamplePicker
      label="形"
      value={value}
      options={SHAPES}
      note="見本の色は例です。いまの色のまま、形だけが変わります"
      onChange={onChange}
    />
  );
}
