import type { Ar360Config, LpBlock } from './config';

export const EXAMPLE_IDS = [
  'starHunt',
  'openingParty',
  'aquarium',
  'harborFireworks',
  'snowyChristmas',
  'ourStory',
] as const;
export type ExampleId = (typeof EXAMPLE_IDS)[number];

/** トップの「例から始める」で選ぶ、完成した 360 度 AR の設定。名前は設定の title を使う */
export type Example = {
  id: ExampleId;
  /** 向いている使いみち（例の名前の下に出す） */
  use: string;
  config: Ar360Config;
};

const NO_UI: Ar360Config['ui'] = {
  compass: 'none',
  viewToggle: 'bottom',
  sound: 'none',
  recenter: 'bottom',
  counter: 'none',
  reticle: false,
};

const lp = (
  colors: Pick<Ar360Config['lp'], 'background' | 'textColor' | 'buttonColor' | 'buttonTextColor'>,
  blocks: LpBlock[],
): Ar360Config['lp'] => ({
  align: 'center',
  verticalPosition: 'center',
  ...colors,
  font: 'rounded',
  buttonRadius: 'pill',
  blocks,
});

/**
 * 文言は利用者が決めること（景品・割引・日付・実在の名前）を書かない。そのまま公開されても事実と違わないようにする。
 * 見た目を変えたら public/examples/<id>.jpg を撮り直す
 */
export const EXAMPLES: Example[] = [
  {
    id: 'starHunt',
    use: 'お店・イベントの回遊',
    config: {
      arType: 'ar360',
      preset: 'treasureHunt',
      title: 'ふしぎな森の星さがし',
      description: 'ふしぎな森に隠れた 5 つの星を探す AR です',
      background: { type: 'scene', scene: 'magic-forest' },
      objects: [
        {
          shape: 'star',
          color: '#FFD84D',
          label: '金の星',
          azimuth: 350,
          distance: 5,
          height: 0.3,
        },
        {
          shape: 'star',
          color: '#7FD6FF',
          label: '水色の星',
          azimuth: 72,
          distance: 4,
          height: 1.2,
        },
        {
          shape: 'star',
          color: '#FF8FC7',
          label: '桃色の星',
          azimuth: 145,
          distance: 6,
          height: -0.3,
        },
        {
          shape: 'star',
          color: '#9CF29C',
          label: '緑の星',
          azimuth: 215,
          distance: 4.5,
          height: 1,
        },
        {
          shape: 'star',
          color: '#FF9A4D',
          label: 'だいだいの星',
          azimuth: 288,
          distance: 5.5,
          height: 0.2,
        },
      ].map((o) => ({ ...o, glow: true, spin: false })) as Ar360Config['objects'],
      layout: { type: 'manual' },
      features: {
        findGame: true,
        spatialAudio: false,
        fireworks: true,
        walking: false,
        ambient: { type: 'none' },
        completion: {
          type: 'message',
          heading: 'ぜんぶ見つけた！',
          text: 'ふしぎな森の星さがし、クリアです。遊んでくれてありがとう。',
        },
      },
      lp: lp(
        {
          background: { type: 'gradient', from: '#070B2A', to: '#3A3480' },
          textColor: '#FFFFFF',
          buttonColor: '#FFD84D',
          buttonTextColor: '#14213D',
        },
        [
          { type: 'heading', text: 'ふしぎな森の星さがし', size: 'large' },
          { type: 'text', text: 'まわりの森に、光る星が 5 つ隠れています。' },
          { type: 'spacer', size: 'small' },
          { type: 'button', text: '探しに行く' },
          { type: 'spacer', size: 'small' },
          { type: 'howTo' },
        ],
      ),
      ui: { ...NO_UI, compass: 'top', sound: 'bottom', counter: 'top', reticle: true },
    },
  },
  {
    id: 'openingParty',
    use: '開店・周年・セール',
    config: {
      arType: 'ar360',
      preset: 'celebration',
      title: '開店のお祝い',
      description: '風船と紙吹雪でお祝いする AR です',
      background: { type: 'scene', scene: 'party-hall' },
      objects: [
        {
          shape: 'gift',
          color: '#D7263D',
          label: '',
          azimuth: 0,
          distance: 4,
          height: -0.8,
          scale: 1.4,
        },
        { shape: 'balloon', color: '#FF4A53', label: '', azimuth: 338, distance: 5, height: 0.6 },
        { shape: 'balloon', color: '#FFD23F', label: '', azimuth: 22, distance: 5, height: 0.9 },
        { shape: 'balloon', color: '#4A8FFF', label: '', azimuth: 70, distance: 5, height: 0.3 },
        { shape: 'balloon', color: '#FF8FC7', label: '', azimuth: 130, distance: 5, height: 0.8 },
        { shape: 'gift', color: '#1E8E3E', label: '', azimuth: 180, distance: 4, height: -0.8 },
        { shape: 'balloon', color: '#9B6BFF', label: '', azimuth: 230, distance: 5, height: 0.5 },
        { shape: 'balloon', color: '#3CC48A', label: '', azimuth: 290, distance: 5, height: 0.9 },
      ].map((o) => ({ ...o, spin: false })) as Ar360Config['objects'],
      layout: { type: 'manual' },
      features: {
        findGame: false,
        spatialAudio: false,
        fireworks: true,
        walking: false,
        ambient: { type: 'confetti', colors: ['#FF4A53', '#4A8FFF', '#FFD23F'], amount: 'normal' },
      },
      lp: lp(
        {
          background: { type: 'gradient', from: '#BFE3FF', to: '#FFF3DC' },
          textColor: '#14213D',
          buttonColor: '#D7263D',
          buttonTextColor: '#FFFFFF',
        },
        [
          { type: 'heading', text: '開店しました！', size: 'large' },
          {
            type: 'text',
            text: '風船と紙吹雪で、一緒にお祝いしてください。空をタップすると花火も上がります。',
          },
          { type: 'spacer', size: 'small' },
          { type: 'button', text: 'お祝いを見る' },
          { type: 'spacer', size: 'small' },
          { type: 'howTo' },
          { type: 'spacer', size: 'small' },
          { type: 'share', text: '友だちに教える' },
        ],
      ),
      ui: { ...NO_UI, sound: 'bottom', photo: 'bottom' },
    },
  },
  {
    id: 'aquarium',
    use: '観光・子ども向けの体験',
    config: {
      arType: 'ar360',
      preset: 'showcase',
      title: '空飛ぶ水族館',
      description: 'まわりを魚が泳ぐ AR です',
      background: { type: 'scene', scene: 'underwater-reef' },
      objects: [
        {
          shape: 'fish',
          color: '#FF8A3D',
          label: '',
          azimuth: 0,
          distance: 3.5,
          height: 0.2,
          scale: 1.2,
          orbit: 'slow',
        },
        {
          shape: 'fish',
          color: '#FFD23F',
          label: '',
          azimuth: 330,
          distance: 4.5,
          height: 1,
          orbit: 'slow',
        },
        {
          shape: 'fish',
          color: '#FF5C8A',
          label: '',
          azimuth: 300,
          distance: 5.5,
          height: -0.5,
          orbit: 'slow',
        },
        {
          shape: 'fish',
          color: '#FFFFFF',
          label: '',
          azimuth: 60,
          distance: 4.5,
          height: 1,
          scale: 0.8,
          orbit: 'slow',
        },
        {
          shape: 'fish',
          color: '#9B6BFF',
          label: '',
          azimuth: 120,
          distance: 3.5,
          height: 0.2,
          orbit: 'slow',
        },
        {
          shape: 'fish',
          color: '#FF8A3D',
          label: '',
          azimuth: 170,
          distance: 5.5,
          height: -0.5,
          scale: 1.4,
          orbit: 'slow',
        },
        {
          shape: 'fish',
          color: '#FFD23F',
          label: '',
          azimuth: 210,
          distance: 4.5,
          height: 1,
          orbit: 'slow',
        },
        {
          shape: 'fish',
          color: '#7CF2C4',
          label: '',
          azimuth: 250,
          distance: 3.5,
          height: 0.2,
          scale: 0.9,
          orbit: 'slow',
        },
      ].map((o) => ({ ...o, spin: false })) as Ar360Config['objects'],
      layout: { type: 'manual' },
      features: {
        findGame: false,
        spatialAudio: false,
        fireworks: false,
        walking: false,
        ambient: { type: 'bubbles', colors: ['#BDEBFF', '#FFFFFF'], amount: 'normal' },
      },
      lp: lp(
        {
          background: { type: 'gradient', from: '#0A3F73', to: '#12708F' },
          textColor: '#FFFFFF',
          buttonColor: '#FFD23F',
          buttonTextColor: '#0B3C5D',
        },
        [
          { type: 'heading', text: '空飛ぶ水族館', size: 'large' },
          {
            type: 'text',
            text: 'スマホを上下左右に動かして、まわりを泳ぐ魚たちを見つけてください。',
          },
          { type: 'spacer', size: 'small' },
          { type: 'button', text: '水族館に入る' },
          { type: 'spacer', size: 'small' },
          { type: 'howTo' },
        ],
      ),
      ui: { ...NO_UI, photo: 'bottom' },
    },
  },
  {
    id: 'harborFireworks',
    use: '夏祭り・夜のイベント',
    config: {
      arType: 'ar360',
      preset: 'skyFireworks',
      title: '夏祭りの花火',
      description: '空をタップして花火を上げる AR です',
      background: { type: 'scene', scene: 'summer-festival-night' },
      objects: [
        {
          shape: 'star',
          color: '#FFD84D',
          label: '',
          height: 1.6,
          glow: true,
          spin: false,
          scale: 0.7,
        },
        {
          shape: 'star',
          color: '#FF8FC7',
          label: '',
          height: 1.6,
          glow: true,
          spin: false,
          scale: 0.7,
        },
      ],
      layout: { type: 'front', distance: 7 },
      features: {
        findGame: false,
        spatialAudio: false,
        fireworks: true,
        walking: false,
        ambient: { type: 'none' },
      },
      lp: lp(
        {
          background: { type: 'gradient', from: '#050817', to: '#2B2560' },
          textColor: '#FFFFFF',
          buttonColor: '#FF5C8A',
          buttonTextColor: '#14213D',
        },
        [
          { type: 'heading', text: '夏祭りの花火', size: 'large' },
          { type: 'text', text: 'スマホを空に向けて、空をタップすると花火が上がります。' },
          { type: 'spacer', size: 'small' },
          { type: 'button', text: '花火を上げる' },
          { type: 'spacer', size: 'small' },
          { type: 'howTo' },
        ],
      ),
      ui: { ...NO_UI, sound: 'bottom', photo: 'bottom' },
    },
  },
  {
    id: 'snowyChristmas',
    use: '冬の店頭・季節の企画',
    config: {
      arType: 'ar360',
      preset: 'seasonal',
      title: '雪のクリスマス',
      description: '雪の中でツリーと写真を撮れる AR です',
      background: { type: 'scene', scene: 'snow-forest-dusk' },
      objects: [
        {
          shape: 'christmasTree',
          color: '#1E8E3E',
          label: '',
          azimuth: 0,
          distance: 4,
          height: -0.2,
          scale: 1.8,
        },
        { shape: 'gift', color: '#D7263D', label: '', azimuth: 330, distance: 4.5, height: -0.7 },
        { shape: 'gift', color: '#2E6BE5', label: '', azimuth: 30, distance: 4.5, height: -0.7 },
      ].map((o) => ({ ...o, spin: false })) as Ar360Config['objects'],
      layout: { type: 'manual' },
      features: {
        findGame: false,
        spatialAudio: false,
        fireworks: false,
        walking: false,
        ambient: { type: 'snow', colors: ['#FFFFFF'], amount: 'normal' },
      },
      lp: lp(
        {
          background: { type: 'gradient', from: '#0E1B45', to: '#34508C' },
          textColor: '#FFFFFF',
          buttonColor: '#D7263D',
          buttonTextColor: '#FFFFFF',
        },
        [
          { type: 'heading', text: '雪のクリスマス', size: 'large' },
          { type: 'text', text: '雪の中のツリーと一緒に、記念の写真を撮れます。' },
          { type: 'spacer', size: 'small' },
          { type: 'button', text: 'ツリーを見る' },
          { type: 'spacer', size: 'small' },
          { type: 'howTo' },
        ],
      ),
      ui: { ...NO_UI, photo: 'bottom', photoCaption: 'メリークリスマス' },
    },
  },
  {
    id: 'ourStory',
    use: '会社の紹介・周年・展示',
    config: {
      arType: 'ar360',
      preset: 'showcase',
      title: 'わたしたちの歩み',
      description: 'これまでの節目を、見回しながらたどる AR です',
      background: { type: 'scene', scene: 'museum-hall' },
      objects: [
        { shape: 'sphere', color: '#FFD84D', label: 'はじまり' },
        { shape: 'heart', color: '#FF5C8A', label: '最初の仲間' },
        { shape: 'gem', color: '#7FD6FF', label: 'ひらめき' },
        { shape: 'flower', color: '#FF9EBB', label: '広がる輪' },
        { shape: 'coin', color: '#FFC83D', label: '大きな節目' },
        { shape: 'star', color: '#FFFFFF', label: 'これから' },
      ].map((o) => ({ ...o, spin: false })) as Ar360Config['objects'],
      layout: { type: 'spiral', distance: 5 },
      features: {
        findGame: false,
        spatialAudio: false,
        fireworks: false,
        walking: false,
        ambient: { type: 'sparkle', colors: ['#FFF4C2', '#FFFFFF'], amount: 'few' },
      },
      lp: lp(
        {
          background: { type: 'gradient', from: '#2C2454', to: '#8A4A6B' },
          textColor: '#FFFFFF',
          buttonColor: '#FFD84D',
          buttonTextColor: '#2C1F45',
        },
        [
          { type: 'heading', text: 'わたしたちの歩み', size: 'large' },
          { type: 'text', text: '正面から右へ見回すと、これまでの節目を順にたどれます。' },
          { type: 'spacer', size: 'small' },
          { type: 'button', text: '歩みをたどる' },
          { type: 'spacer', size: 'small' },
          { type: 'howTo' },
        ],
      ),
      ui: { ...NO_UI, compass: 'top' },
    },
  },
];

export function exampleConfig(id: ExampleId): Ar360Config {
  return (EXAMPLES.find((e) => e.id === id) as Example).config;
}
