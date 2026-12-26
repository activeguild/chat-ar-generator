import { SEASONS, type Season } from '../ar360/seasons';

/**
 * 季節・行事の見本を付ける選択肢の前置き。360 度と画像トラッキングでは変わる物も見本の絵も違うので、
 * 前置きを分ける（docs/specs/season-choice-samples.md の決定 2）
 */
export const SCENE_PREFIX = 'season-';
export const PART_PREFIX = 'partseason-';

/** parts は、画像トラッキングの部品に当てるか */
export type SeasonSample = { season: Season; parts: boolean };

/** 選択肢の value が指す季節・行事のセット。その見本の選択肢でなければ undefined */
export function sampleSeason(value: string): SeasonSample | undefined {
  const scene = SEASONS.find(({ id }) => value === SCENE_PREFIX + id);
  if (scene !== undefined) return { season: scene, parts: false };
  const part = SEASONS.find(({ id }) => value === PART_PREFIX + id);
  return part && { season: part, parts: true };
}

/** 見本の画像。public/ から配る。画像トラッキングでは景色が変わらないので、周囲の演出の絵にする */
export const seasonSampleImage = ({ season, parts }: SeasonSample) =>
  parts ? `/ambients/${season.ambient.type}.jpg` : `/scenes/${season.scene}.jpg`;

/** Claude に伝えるセットの値。キーは書き出す設定の項目 */
export function seasonSettings({ season, parts }: SeasonSample): Record<string, unknown> {
  const { scene, ambient, sound, colors, frame } = season;
  const shared = { 'features.ambient': ambient, 'features.ambientSound': sound };
  if (parts) return { ...shared, 'parts[].color・features.tap.colors': colors };
  return {
    background: { type: 'scene', scene },
    ...shared,
    'objects[].color': colors,
    'ui.photoFrame': frame,
  };
}

/** システムプロンプトに載せるセットの一覧（360 度の値。画像トラッキングでは、このうち 3 つを使う） */
export const seasonGuide = (): string =>
  SEASONS.map(
    (season) =>
      `- ${season.id}（${season.name}）: ${JSON.stringify(seasonSettings({ season, parts: false }))}`,
  ).join('\n');
