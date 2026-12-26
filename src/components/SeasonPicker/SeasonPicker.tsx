import { type ArConfig, isImageTracking } from '../../lib/ar/config';
import { type Ar360Config, tourScenes } from '../../lib/ar360/config';
import { panoramaLpName } from '../../lib/ar360/editing';
import { hasPaletteColors } from '../../lib/ar360/palettes';
import { applySeason, SEASONS, type Season, seasonOf } from '../../lib/ar360/seasons';
import { KeepHeight } from '../KeepHeight/KeepHeight';
import { SampleChoices } from '../SampleChoices/SampleChoices';
import styles from './SeasonPicker.module.scss';

type Props<T extends ArConfig> = {
  config: T;
  /** separate なら、続けて選んでも「元に戻す」の別の 1 回分にする */
  onChange: (config: T, separate: boolean) => void;
};

const SCENE_OPTIONS = SEASONS.map(({ id, name, scene }) => ({
  value: id,
  label: name,
  image: `/scenes/${scene}.jpg`,
}));

/** 画像トラッキングでは景色が変わらないので、周囲の演出の絵と、付く色を見せる */
const partOptions = (colored: boolean) =>
  SEASONS.map(({ id, name, ambient, colors }) => ({
    value: id,
    label: name,
    image: `/ambients/${ambient.type}.jpg`,
    ...(colored && { colors: [...colors] }),
  }));

const LP_NOTE = 'LP の見た目は、「LP を編集」の「見た目のセット」で同じ季節を選べます';
const SCENE_NOTE = `景色・周囲の演出・環境音・物の色が、まとめて変わります。撮影ボタンを出していれば、写真の枠も変わります。物の形・場所・文字と、花火は変わりません。${LP_NOTE}`;
const PART_NOTE = `周囲の演出・環境音と、3D の形・タップの演出の色が、まとめて変わります。部品の場所・文字、文字・カード・リンクのボタンの色、花火と、かざす画像は変わりません。見本の絵は、周囲の演出の例です。ハロウィンのきらめきは、暗い画像の上で映えます。${LP_NOTE}`;

/** 360 度だけの断り。当てはまるものだけを返す */
function sceneCautions(config: Ar360Config): string[] {
  const lpBackgroundName = panoramaLpName(config.lp);
  // 見つけるゲームが OFF でも、選んである「全部見つけたときの景色」は「機能」の欄に出ていて、同じ景色なら外れる
  const otherScenes =
    tourScenes(config).length > 0 || (config.features.clearScene ?? 'none') !== 'none';
  return [
    ...(lpBackgroundName === null
      ? []
      : [
          `LP の背景が「${lpBackgroundName}」なので、LP の背景も変わります。文字が読めるかを確かめてください`,
        ]),
    ...(otherScenes
      ? ['景色めぐり・全部見つけたときの景色に同じ景色があれば、そちらからは外れます']
      : []),
  ];
}

/** 季節・行事のセットを選んで、体験の雰囲気をまとめて変える（docs/specs/editor-season-sets.md・editor-part-season-sets.md） */
export function SeasonPicker<T extends ArConfig>({ config, onChange }: Props<T>) {
  const current = seasonOf(config);
  const image = isImageTracking(config);
  const needsMute =
    (config.features.ambientSound ?? 'none') !== 'none' && config.ui.sound === 'none';
  const cautions = [
    ...(image ? [] : sceneCautions(config)),
    ...(needsMute ? ['音を消せるように、体験中の UI で「音のボタン」を出すのがおすすめです'] : []),
  ];
  return (
    <>
      <SampleChoices
        label="季節・行事の見本"
        narrow
        options={image ? partOptions(hasPaletteColors(config)) : SCENE_OPTIONS}
        multiple={false}
        value={current === null ? [] : [current]}
        setValue={([id]) => {
          const next = applySeason(config, SEASONS.find((s) => s.id === id) as Season);
          if (next !== config) onChange(next, true);
        }}
      />
      <p className={styles.note}>{image ? PART_NOTE : SCENE_NOTE}</p>
      {/* 選んだ物で文が消えて列が縮むと、下までスクロールしているときに見本の位置がずれる */}
      <KeepHeight resetKey="season">
        {cautions.length === 0 ? null : (
          <div className={styles.notes}>
            {cautions.map((text) => (
              <p key={text} className={styles.note}>
                {text}
              </p>
            ))}
          </div>
        )}
      </KeepHeight>
    </>
  );
}
