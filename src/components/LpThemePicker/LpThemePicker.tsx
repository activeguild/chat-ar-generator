import { type ArConfig, isImageTracking } from '../../lib/ar/config';
import { applyLpTheme, LP_THEMES, themeColors, usesLpTheme } from '../../lib/ar360/lpThemes';
import styles from './LpThemePicker.module.scss';

type Props = { config: ArConfig; onChange: (config: ArConfig) => void };

/** 1 色なら塗り、2 色なら生成ページと同じ上から下へのグラデーション */
const fill = (colors: string[]) =>
  colors.length === 1 ? colors[0] : `linear-gradient(${colors.join(', ')})`;

/** 見た目のセットを選んで、LP の雰囲気をまとめて変える（docs/specs/editor-lp-theme.md） */
export function LpThemePicker({ config, onChange }: Props) {
  return (
    <>
      <ul className={styles.list}>
        {LP_THEMES.map((theme) => {
          const { textColor, buttonColor, font, buttonRadius } = theme.look;
          return (
            <li key={theme.name}>
              <button
                type="button"
                className={`${styles.theme} ${styles[font]}`}
                style={{ background: fill(themeColors(theme)), color: textColor }}
                aria-pressed={usesLpTheme(config.lp, theme)}
                onClick={() => onChange(applyLpTheme(config, theme))}
              >
                <span>{theme.name}</span>
                <span
                  className={`${styles.sample} ${styles[buttonRadius]}`}
                  style={{ background: buttonColor }}
                  aria-hidden="true"
                />
              </button>
            </li>
          );
        })}
      </ul>
      <p className={styles.note}>
        背景・文字・ボタンの色と、書体・ボタンの角がまとめて変わります。画像などの背景も、セットの色に置き換わります。
        {isImageTracking(config)
          ? 'ポスター・配るカード・卓上 POP '
          : '撮った写真の文字の帯・ポスター・配るカード・卓上 POP '}
        の色は、ボタンの色と同じになります
      </p>
    </>
  );
}
