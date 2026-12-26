import { HEX_COLOR, MAX_FIREWORK_COLORS } from '../../lib/ar360/config';
import { FIREWORK_START_COLORS } from '../../lib/ar360/presets';
import { CheckField, ColorListFields, SelectField } from '../EditFields/EditFields';
import styles from './FireworkFields.module.scss';

type Features = { fireworks: boolean; fireworkColors?: string[] };

type Props = {
  features: Features;
  /** 確かめ方（360 度と画像トラッキングで違う） */
  note: string;
  /** features.fireworkColors.<番号> の誤りを引く */
  errorsAt: (path: string) => string[];
  onChange: (patch: Partial<Features>) => void;
};

const MODES = [
  { value: 'auto', label: 'おまかせ（7 色）' },
  { value: 'pick', label: '色を選ぶ' },
] as const;

/** 3D の編集画面の「花火」と、その色（docs/specs/firework-colors.md） */
export function FireworkFields({ features, note, errorsAt, onChange }: Props) {
  const colors = features.fireworkColors ?? [];
  const toggle = (fireworks: boolean) => {
    // OFF にすると直す欄が見えなくなるので、打っている途中の色を残さない
    const right = colors.filter((c) => HEX_COLOR.test(c));
    onChange(right.length === colors.length ? { fireworks } : { fireworks, fireworkColors: right });
  };
  return (
    <>
      <CheckField label="花火" checked={features.fireworks} onChange={toggle} />
      {features.fireworks && (
        <>
          <SelectField
            label="花火の色"
            value={colors.length === 0 ? 'auto' : 'pick'}
            options={MODES}
            onChange={(mode) =>
              onChange({ fireworkColors: mode === 'auto' ? [] : [...FIREWORK_START_COLORS] })
            }
          />
          {colors.length > 0 && (
            <ColorListFields
              name="花火の色"
              colors={colors}
              max={MAX_FIREWORK_COLORS}
              fallback={FIREWORK_START_COLORS[1]}
              errorsAt={(i) => errorsAt(`features.fireworkColors.${i}`)}
              onChange={(fireworkColors) => onChange({ fireworkColors })}
            />
          )}
          <p className={styles.note}>
            {colors.length > 0 &&
              '色は、上から順に 1 発ずつ入れ替わります。暗い色は夜の景色で、白は明るい景色や白い画像の上で見えにくくなります。'}
            {note}
          </p>
        </>
      )}
    </>
  );
}
