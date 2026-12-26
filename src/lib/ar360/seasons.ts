import { type ArConfig, isImageTracking } from '../ar/config';
import { type AmbientSound, type Ar360Config, showsPhoto } from './config';
import { stableJson } from './editing';
import { applyPalette } from './palettes';
import { ambientOf } from './presets';
import type { SceneId } from './scenes';

/** 体験の雰囲気をまとめて変える、季節・行事のセット（docs/specs/editor-season-sets.md・editor-part-season-sets.md） */
export type Season = {
  id: string;
  name: string;
  scene: SceneId;
  ambient: NonNullable<Ar360Config['features']['ambient']>;
  /** 「なし」は持たせない。鳴る音が環境音だけの AR で、音のボタン（ui.sound）が誤りになる */
  sound: Exclude<AmbientSound, 'none'>;
  /** 置いた物の色。景色の上で見分けやすい色にする */
  colors: readonly string[];
  frame: NonNullable<Ar360Config['ui']['photoFrame']>;
};

/** 1 年の順。id と名前は LP の季節・行事のセット（LP_SEASON_THEMES）とそろえる */
export const SEASONS: readonly Season[] = [
  {
    id: 'newYear',
    name: 'お正月',
    scene: 'new-year-shrine',
    ambient: { type: 'confetti', colors: ['#D7263D', '#F2C14E', '#FFFFFF'], amount: 'normal' },
    sound: 'birds',
    colors: ['#F2C14E', '#FFFFFF', '#D7263D', '#2F7D4F'],
    frame: 'seigaiha',
  },
  {
    id: 'valentine',
    name: 'バレンタイン',
    scene: 'sweets-shop',
    ambient: ambientOf('hearts'),
    sound: 'birds',
    colors: ['#E0245E', '#5A2A1E', '#FFD6E0', '#FF8FA8'],
    frame: 'hearts',
  },
  {
    id: 'sakura',
    name: 'さくら',
    scene: 'sakura-day',
    ambient: ambientOf('petals'),
    sound: 'birds',
    colors: ['#E56B94', '#FFFFFF', '#7DB46C', '#FFD6E3'],
    frame: 'sakura',
  },
  {
    id: 'hydrangea',
    name: 'あじさい',
    scene: 'hydrangea-garden',
    ambient: ambientOf('rain'),
    sound: 'rain',
    colors: ['#5B4BB5', '#8FA8F0', '#F4B6D8', '#FFFFFF', '#3BA99C'],
    frame: 'instant',
  },
  {
    id: 'summerFestival',
    name: '夏祭り',
    scene: 'summer-festival-night',
    ambient: ambientOf('lanterns'),
    sound: 'insects',
    colors: ['#FF5A3C', '#FFD23F', '#3FC1F0', '#FFFFFF', '#FF7EB6'],
    frame: 'stars',
  },
  {
    id: 'sunflower',
    name: 'ひまわり',
    scene: 'sunflower-field',
    ambient: ambientOf('butterflies'),
    sound: 'cicadas',
    colors: ['#FF8C1A', '#FFFFFF', '#E5383B', '#2E9E5B', '#FFD23F'],
    frame: 'white',
  },
  {
    id: 'autumn',
    name: '紅葉',
    scene: 'autumn-garden-day',
    ambient: ambientOf('leaves'),
    sound: 'stream',
    colors: ['#D9452B', '#F2A03D', '#F4D35E', '#7A3E1D', '#FFF3E0'],
    frame: 'maple',
  },
  {
    id: 'halloween',
    name: 'ハロウィン',
    scene: 'halloween-garden',
    ambient: { type: 'sparkle', colors: ['#FF9A3C', '#C08BFF'], amount: 'normal' },
    sound: 'wind',
    colors: ['#FF7A1A', '#9B5DE5', '#B6FF3B', '#FFF1E0'],
    frame: 'halloween',
  },
  {
    id: 'christmas',
    name: 'クリスマス',
    scene: 'christmas-room',
    ambient: ambientOf('stars'),
    sound: 'fire',
    colors: ['#C81E3A', '#1E8E3E', '#F4C542', '#FFFFFF'],
    frame: 'gold',
  },
  {
    id: 'snow',
    name: '雪',
    scene: 'snow-forest-dusk',
    ambient: ambientOf('snow'),
    sound: 'wind',
    colors: ['#5AA9E6', '#FFFFFF', '#2A5FA8', '#BFE3FF', '#F7B267'],
    frame: 'snow',
  },
];

function withScene(config: Ar360Config, season: Season): Ar360Config {
  const { background, features, ui } = config;
  const { scene, ambient, sound, frame } = season;
  const { sceneTour, clearScene } = features;
  return {
    ...applyPalette(config, season),
    background:
      background.type === 'scene' && background.scene === scene
        ? background
        : { type: 'scene', scene },
    features: {
      ...features,
      ambient,
      ambientSound: sound,
      // 背景と同じ景色が残ると誤りになり、押しただけで確定できなくなる
      ...(sceneTour !== undefined && { sceneTour: sceneTour.filter((s) => s !== scene) }),
      ...(clearScene === scene && { clearScene: 'none' }),
    },
    ui: showsPhoto(ui.photo) ? { ...ui, photoFrame: frame } : ui,
  };
}

/** 画像トラッキングには景色と写真の枠が無いので、残りの 3 つを変える */
function withSeason(config: ArConfig, season: Season): ArConfig {
  if (!isImageTracking(config)) return withScene(config, season);
  const { ambient, sound } = season;
  const colored = applyPalette(config, season);
  return { ...colored, features: { ...colored.features, ambient, ambientSound: sound } };
}

/** 比べるための文字列。色の大文字・小文字は区別しない */
const lookKey = (config: ArConfig) => stableJson(config).toUpperCase();

const usesSeason = (config: ArConfig, season: Season) =>
  lookKey(config) === lookKey(withSeason(config, season));

/** いまの設定が当てたとおりのセットの id。無ければ null */
export function seasonOf(config: ArConfig): string | null {
  return SEASONS.find((season) => usesSeason(config, season))?.id ?? null;
}

/** 景色・周囲の演出・環境音・物の色・写真の枠（画像トラッキングでは、そこにある物）をまとめて変える。ほかは変えない */
export function applySeason<T extends ArConfig>(config: T, season: Season): T;
export function applySeason(config: ArConfig, season: Season): ArConfig {
  // 見た目の変わらない変更で、元に戻す・確定が押せないようにする
  return usesSeason(config, season) ? config : withSeason(config, season);
}
