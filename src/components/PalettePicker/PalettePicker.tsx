import type { Ar360Config } from '../../lib/ar360/config';
import { applyPalette, PALETTES, usesPalette } from '../../lib/ar360/palettes';
import styles from './PalettePicker.module.scss';

type Props = { config: Ar360Config; onChange: (config: Ar360Config) => void };

/** 配色のセットを選んで、置いた物の色をまとめて変える（docs/specs/editor-palette.md） */
export function PalettePicker({ config, onChange }: Props) {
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
      <p className={styles.note}>
        置いた物すべての色が、一覧の順に変わります。押したときの演出の色も、物に合わせて変わります。背景・周囲の演出・LP
        の色は変わりません。1 つずつの色は、物を選んで直せます
      </p>
    </>
  );
}
