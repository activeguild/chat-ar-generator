import { MapPin } from 'lucide-react';
import { layoutSampleImage } from '../../lib/ar/layoutSamples';
import type { Ar360Config } from '../../lib/ar360/config';
import { SamplePicker } from '../SamplePicker/SamplePicker';

type LayoutType = Ar360Config['layout']['type'];

type Props = {
  value: LayoutType;
  /** separate なら、続けて選んでも「元に戻す」の別の 1 回分にする */
  onChange: (type: LayoutType, separate?: boolean) => void;
};

const sample = (value: Exclude<LayoutType, 'manual'>, label: string) => ({
  value,
  label,
  image: layoutSampleImage(value),
});

const LAYOUTS = [
  sample('ring', 'ぐるり一周'),
  sample('arc', '正面に弧'),
  sample('front', '正面に集める'),
  sample('scatter', 'ばらばら'),
  sample('spiral', 'らせん'),
  { value: 'manual', label: '個別に指定', icon: MapPin },
] as const;

/** 物の並べ方を、名前の選択欄か、見本の絵から選ぶ（docs/specs/editor-layout-picker.md） */
export function LayoutPicker({ value, onChange }: Props) {
  return (
    <SamplePicker
      label="並べ方"
      value={value}
      options={LAYOUTS}
      note="青い人が体験する人、うすい青の向きが最初に見える正面です。物の数や色は例です。選ぶと、1 つずつ決めた場所は、並べ方に合わせて変わります"
      onChange={onChange}
    />
  );
}
