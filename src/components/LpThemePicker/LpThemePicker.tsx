import { useEffect } from 'react';
import { type ArConfig, isImageTracking } from '../../lib/ar/config';
import {
  applyLpTheme,
  LP_BASIC_THEMES,
  LP_SEASON_THEMES,
  type LpTheme,
  themeBackground,
  usesLpTheme,
} from '../../lib/ar360/lpThemes';
import { FoldGroup, useFold } from '../FoldGroup/FoldGroup';
import styles from './LpThemePicker.module.scss';

type Props = { config: ArConfig; onChange: (config: ArConfig) => void };

const SEASONS = '季節・行事のセット';

/** 撮った写真のうち、ボタンの色になる所。色の決まった枠では、文字の帯も無いので何も書かない */
function photoPart(config: ArConfig): string {
  if (isImageTracking(config)) return '';
  const { photoFrame = 'none' } = config.ui;
  if (photoFrame === 'none') return '撮った写真の文字の帯・';
  return photoFrame === 'color' ? '撮った写真の枠・' : '';
}

/** 見た目のセットを選んで、LP の雰囲気をまとめて変える（docs/specs/editor-lp-theme.md） */
export function LpThemePicker({ config, onChange }: Props) {
  const [, setOpen] = useFold(SEASONS);
  const season = LP_SEASON_THEMES.find((theme) => usesLpTheme(config.lp, theme))?.id;
  // 選んだ印が、閉じた欄に隠れないようにする（docs/specs/lp-season-themes.md の R3）
  // biome-ignore lint/correctness/useExhaustiveDependencies: 季節のセットが替わったときにだけ開く（setOpen は毎回作り直される）
  useEffect(() => {
    if (season !== undefined) setOpen(true);
  }, [season]);
  return (
    <>
      <LpThemeList themes={LP_BASIC_THEMES} config={config} onChange={onChange} />
      <FoldGroup title={SEASONS}>
        <LpThemeList themes={LP_SEASON_THEMES} config={config} onChange={onChange} />
      </FoldGroup>
      <p className={styles.note}>
        背景・文字・ボタンの色と、書体・ボタンの角がまとめて変わります。画像などの背景も、セットの色に置き換わります。
        {photoPart(config)}ポスター・配るカード・シール・卓上 POP・SNS
        の画像の色は、ボタンの色と同じになります
      </p>
    </>
  );
}

/** 見た目のセットを、その色・書体で名前を書いたボタンで並べる */
export function LpThemeList({ themes, config, onChange }: Props & { themes: readonly LpTheme[] }) {
  return (
    <ul className={styles.list}>
      {themes.map((theme) => {
        const { textColor, buttonColor, font, buttonRadius } = theme.look;
        return (
          <li key={theme.id}>
            <button
              type="button"
              className={`${styles.theme} ${styles[`font-${font}`]}`}
              style={{ background: themeBackground(theme), color: textColor }}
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
  );
}
