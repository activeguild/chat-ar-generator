import { SamplePicker } from '../SamplePicker/SamplePicker';

type Props<T extends string> = {
  label: string;
  /** 360 度は entrance、画像トラッキングは appear。同じ値でも見本の動きが違う */
  kind: 'entrance' | 'appear';
  value: T;
  options: readonly { value: T; label: string }[];
  /** separate なら、続けて選んでも「元に戻す」の別の 1 回分にする */
  onChange: (entrance: T, separate?: boolean) => void;
};

/** 物の登場のしかたを、名前の選択欄か、動く見本から選ぶ（docs/specs/editor-entrance-picker.md） */
export function EntrancePicker<T extends string>({
  label,
  kind,
  value,
  options,
  onChange,
}: Props<T>) {
  return (
    <SamplePicker
      label={label}
      value={value}
      options={options.map((option) => ({ ...option, entrance: `${kind}-${option.value}` }))}
      note="印の形と動く高さは例です。登場のしかただけが変わります"
      onChange={onChange}
    />
  );
}
