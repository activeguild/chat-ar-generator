import type { Ar360Config } from '../../lib/ar360/config';
import { tourScenes } from '../../lib/ar360/config';
import { panoramaLpName } from '../../lib/ar360/editing';
import { applySeason, SEASONS, type Season, seasonOf } from '../../lib/ar360/seasons';
import { KeepHeight } from '../KeepHeight/KeepHeight';
import { SampleChoices } from '../SampleChoices/SampleChoices';
import styles from './SeasonPicker.module.scss';

type Props = {
  config: Ar360Config;
  /** separate なら、続けて選んでも「元に戻す」の別の 1 回分にする */
  onChange: (config: Ar360Config, separate: boolean) => void;
};

const OPTIONS = SEASONS.map(({ id, name, scene }) => ({
  value: id,
  label: name,
  image: `/scenes/${scene}.jpg`,
}));

/** 季節・行事のセットを選んで、体験の雰囲気をまとめて変える（docs/specs/editor-season-sets.md） */
export function SeasonPicker({ config, onChange }: Props) {
  const current = seasonOf(config);
  const lpBackgroundName = panoramaLpName(config.lp);
  // 見つけるゲームが OFF でも、選んである「全部見つけたときの景色」は「機能」の欄に出ていて、同じ景色なら外れる
  const otherScenes =
    tourScenes(config).length > 0 || (config.features.clearScene ?? 'none') !== 'none';
  const needsMute =
    (config.features.ambientSound ?? 'none') !== 'none' && config.ui.sound === 'none';
  return (
    <>
      <SampleChoices
        label="季節・行事の見本"
        narrow
        options={OPTIONS}
        multiple={false}
        value={current === null ? [] : [current]}
        setValue={([id]) => {
          const next = applySeason(config, SEASONS.find((s) => s.id === id) as Season);
          if (next !== config) onChange(next, true);
        }}
      />
      <p className={styles.note}>
        景色・周囲の演出・環境音・物の色が、まとめて変わります。撮影ボタンを出していれば、写真の枠も変わります。物の形・場所・文字は変わりません。LP
        の見た目は、「LP を編集」の「見た目のセット」で同じ季節を選べます
      </p>
      {/* 選んだ物で文が消えて列が縮むと、下までスクロールしているときに見本の位置がずれる */}
      <KeepHeight resetKey="season">
        {lpBackgroundName !== null || otherScenes || needsMute ? (
          <div className={styles.notes}>
            {lpBackgroundName !== null && (
              <p className={styles.note}>
                LP の背景が「{lpBackgroundName}」なので、LP
                の背景も変わります。文字が読めるかを確かめてください
              </p>
            )}
            {otherScenes && (
              <p className={styles.note}>
                景色めぐり・全部見つけたときの景色に同じ景色があれば、そちらからは外れます
              </p>
            )}
            {needsMute && (
              <p className={styles.note}>
                音を消せるように、体験中の UI で「音のボタン」を出すのがおすすめです
              </p>
            )}
          </div>
        ) : null}
      </KeepHeight>
    </>
  );
}
