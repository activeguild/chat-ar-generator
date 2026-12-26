import { SamplePicker } from '../SamplePicker/SamplePicker';

const NOTES = {
  burst: '見本の色と粒の量は例です。桜の花びらはいつも桜色、ほかの粒は置いた物の色から決まります',
  fall: '見本の色と粒の量は例です。別の演出を選ぶと、下のタップの色も、その演出に合う色に変わります',
};

type Props<T extends string> = {
  label: string;
  /** 360 度は押した物から弾け（burst）、画像トラッキングは画像の上から降る（fall） */
  kind: 'burst' | 'fall';
  value: T;
  /** 演出の値と名前。値は見本の粒の種類にもなる */
  options: readonly { value: T; label: string }[];
  /** separate なら、続けて選んでも「元に戻す」の別の 1 回分にする */
  onChange: (tap: T, separate?: boolean) => void;
};

/** 物を押したときの演出を、名前の選択欄か、動く見本から選ぶ（docs/specs/editor-tap-picker.md） */
export function TapPicker<T extends string>({ label, kind, value, options, onChange }: Props<T>) {
  return (
    <SamplePicker
      label={label}
      value={value}
      options={options.map((option) => ({
        ...option,
        tap: option.value,
        tapFalls: kind === 'fall',
      }))}
      note={NOTES[kind]}
      onChange={onChange}
    />
  );
}
