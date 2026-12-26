import { type ArConfig, isImageTracking } from '../../lib/ar/config';
import { applyPalette, hasPaletteColors, PALETTES, usesPalette } from '../../lib/ar360/palettes';
import styles from './PalettePicker.module.scss';

type Props<T extends ArConfig> = { config: T; onChange: (config: T) => void };

const AR360_NOTE =
  '置いた物すべての色が、一覧の順に変わります。押したときの演出の色も、物に合わせて変わります（桜の花びらは桜色のまま）。背景・花火・周囲の演出・LP の色は変わりません。1 つずつの色は、物を選んで直せます';
const IMAGE_TRACKING_NOTE =
  '3D の形の色が、部品の一覧の順に変わります。タップの演出の色も一緒に変わります。文字・カード・リンクのボタン・花火・周囲の演出・LP の色は変わりません。1 つずつの色は、部品や「機能」を選んで直せます';

/** 配色のセットを選んで、置いた物の色をまとめて変える（docs/specs/editor-palette.md） */
export function PalettePicker<T extends ArConfig>({ config, onChange }: Props<T>) {
  if (!hasPaletteColors(config)) {
    return (
      <p className={styles.note}>
        3D の形を足すか、「機能」でタップの演出を選ぶと、ここで色をまとめて変えられます
      </p>
    );
  }
  return (
    <>
      <ul className={styles.list}>
        {PALETTES.map((palette) => (
          <li key={palette.name}>
            <button
              type="button"
              className={styles.palette}
              aria-pressed={usesPalette(config, palette)}
              onClick={() => onChange(applyPalette(config, palette))}
            >
              <span>{palette.name}</span>
              <span className={styles.swatches} aria-hidden="true">
                {palette.colors.map((color) => (
                  <span key={color} className={styles.swatch} style={{ background: color }} />
                ))}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p className={styles.note}>{isImageTracking(config) ? IMAGE_TRACKING_NOTE : AR360_NOTE}</p>
    </>
  );
}
