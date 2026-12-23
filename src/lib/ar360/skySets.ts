import type { Ar360Config } from './config';

type Procedural = Extract<Ar360Config['background'], { type: 'procedural' }>;

/** 自動生成の背景をまとめて変えるセット（docs/specs/editor-sky-set.md） */
export type SkySet = Pick<
  Procedural,
  'sky' | 'stars' | 'celestial' | 'mountains' | 'ground' | 'gridLine'
> & {
  name: string;
  /** 雲・海・街並みの色。背景に置いてあるときだけ使う */
  clouds: string;
  sea: { color: string; waveColor: string };
  city: { color: string; windowColor: string };
};

export const SKY_SETS: readonly SkySet[] = [
  {
    name: '朝',
    sky: { top: '#5B8FD0', middle: '#F3C6C0', horizon: '#FFE3B0' },
    stars: 0,
    celestial: 'sun',
    mountains: { far: '#B79BB8', near: '#7C7A9E' },
    ground: '#9DAF8C',
    gridLine: '#C2CEB0',
    clouds: '#FFEDE3',
    sea: { color: '#4F86AE', waveColor: '#FFE6CF' },
    city: { color: '#6B7395', windowColor: '#FFE7B0' },
  },
  {
    name: '晴れ',
    sky: { top: '#1F74D1', middle: '#6DB5F0', horizon: '#DDF1FB' },
    stars: 0,
    celestial: 'sun',
    mountains: { far: '#8FB4D1', near: '#5D9468' },
    ground: '#8CBF6E',
    gridLine: '#B5D99A',
    clouds: '#FFFFFF',
    sea: { color: '#1C78B5', waveColor: '#D8F3FB' },
    city: { color: '#8CA0B8', windowColor: '#E3F2FA' },
  },
  {
    name: 'くもり',
    sky: { top: '#7D8B99', middle: '#A9B4BD', horizon: '#D5DADD' },
    stars: 0,
    celestial: 'none',
    mountains: { far: '#95A1A9', near: '#6B7A78' },
    ground: '#84907C',
    gridLine: '#A7B09F',
    clouds: '#EEF1F3',
    sea: { color: '#5D7685', waveColor: '#C6D2D8' },
    city: { color: '#6C7883', windowColor: '#F5E3B5' },
  },
  {
    name: '夕焼け',
    sky: { top: '#3B3F86', middle: '#E0697A', horizon: '#FFB35C' },
    stars: 0,
    celestial: 'sun',
    mountains: { far: '#8E4A6E', near: '#4C2C54' },
    ground: '#5A3B4C',
    gridLine: '#86586A',
    clouds: '#FFC2A1',
    sea: { color: '#5A3F74', waveColor: '#FFBE85' },
    city: { color: '#3A2348', windowColor: '#FFD27A' },
  },
  {
    name: '夕暮れ',
    sky: { top: '#141B4D', middle: '#4B4A94', horizon: '#F29A8E' },
    stars: 60,
    celestial: 'moon',
    mountains: { far: '#4A4478', near: '#252350' },
    ground: '#23244A',
    gridLine: '#3F4177',
    clouds: '#8C7DB5',
    sea: { color: '#232A5E', waveColor: '#8E86C4' },
    city: { color: '#1A1B40', windowColor: '#FFD98A' },
  },
  {
    name: '月夜',
    sky: { top: '#0B1026', middle: '#1B2A4A', horizon: '#3A506B' },
    stars: 300,
    celestial: 'moon',
    mountains: { far: '#2A3550', near: '#141B2D' },
    ground: '#0E1320',
    gridLine: '#2E6BE5',
    clouds: '#5D7291',
    sea: { color: '#12294A', waveColor: '#6C8DB5' },
    city: { color: '#1B2340', windowColor: '#FFD98A' },
  },
  {
    name: '星空',
    sky: { top: '#03061A', middle: '#0B1440', horizon: '#27366B' },
    stars: 800,
    celestial: 'none',
    mountains: { far: '#1A2450', near: '#0C1230' },
    ground: '#0A0F26',
    gridLine: '#1E2A55',
    clouds: '#2F3D6E',
    sea: { color: '#0A1A3C', waveColor: '#33508C' },
    city: { color: '#0F1632', windowColor: '#FFD98A' },
  },
  {
    name: '雪景色',
    sky: { top: '#8FB3D3', middle: '#C9DCEA', horizon: '#F4F8FB' },
    stars: 0,
    celestial: 'none',
    mountains: { far: '#C3D3E0', near: '#9DB3C6' },
    ground: '#EEF4F8',
    gridLine: '#C9D9E5',
    clouds: '#FFFFFF',
    sea: { color: '#4E7D9B', waveColor: '#E6F3FA' },
    city: { color: '#8496A8', windowColor: '#FFE3A3' },
  },
  {
    name: '夢の空',
    sky: { top: '#7B6BD6', middle: '#F0A6D8', horizon: '#FFE1F0' },
    stars: 0,
    celestial: 'rainbow',
    mountains: { far: '#C9A2E0', near: '#9A7CCB' },
    ground: '#D9B8EC',
    gridLine: '#F3DDFB',
    clouds: '#FFF3FB',
    sea: { color: '#8A7BDC', waveColor: '#FDE3F7' },
    city: { color: '#9B86CF', windowColor: '#FFF0B8' },
  },
];

/** セットの見た目にする。太陽・月・虹の方角と、雲の量・海・街並みを置くかは変えない */
export function applySkySet(background: Procedural, set: SkySet): Procedural {
  const next = withSkySet(background, set);
  // 小文字で書かれた同じ色を大文字に直すだけの変更を作らない（元に戻す・確定が、見た目の変わらない変更で押せてしまう）
  return sameLook(background, next) ? background : next;
}

/** いまの背景が、このセットの見た目そのままか */
export function usesSkySet(background: Procedural, set: SkySet): boolean {
  return sameLook(background, withSkySet(background, set));
}

function withSkySet(background: Procedural, set: SkySet): Procedural {
  const { clouds, water, skyline } = background;
  const { sky, stars, celestial, mountains, ground, gridLine } = set;
  return {
    ...background,
    sky,
    stars,
    celestial,
    mountains,
    ground,
    gridLine,
    ...(clouds && clouds.amount !== 'none' && { clouds: { ...clouds, color: set.clouds } }),
    ...(water?.type === 'sea' && { water: { ...water, ...set.sea } }),
    ...(skyline?.type === 'city' && { skyline: { ...skyline, ...set.city } }),
  };
}

/** 色は大文字・小文字を区別しない */
const sameLook = (a: Procedural, b: Procedural): boolean => lookKey(a) === lookKey(b);

const lookKey = ({ sky, stars, celestial, mountains, ground, gridLine, ...rest }: Procedural) =>
  [
    sky.top,
    sky.middle,
    sky.horizon,
    stars,
    celestial,
    mountains.far,
    mountains.near,
    ground,
    gridLine,
    rest.clouds?.amount !== 'none' && rest.clouds?.color,
    rest.water?.type === 'sea' && [rest.water.color, rest.water.waveColor],
    rest.skyline?.type === 'city' && [rest.skyline.color, rest.skyline.windowColor],
  ]
    .join()
    .toUpperCase();
