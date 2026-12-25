import { SamplePicker } from '../SamplePicker/SamplePicker';

type Props<T extends string> = {
  label: string;
  value: T;
  /** 揺れ方の値と名前。値は見本の動きにもなる */
  options: readonly { value: T; label: string }[];
  /** separate なら、続けて選んでも「元に戻す」の別の 1 回分にする */
  onChange: (motion: T, separate?: boolean) => void;
};

/** 物の揺れ方を、名前の選択欄か、動く見本から選ぶ（docs/specs/editor-motion-picker.md） */
export function MotionPicker<T extends string>({ label, value, options, onChange }: Props<T>) {
  return (
    <SamplePicker
      label={label}
      value={value}
      options={options.map((option) => ({ ...option, motion: option.value }))}
      note="印の形と動きの幅は例です。置いた物の動きだけが変わります"
      onChange={onChange}
    />
  );
}
