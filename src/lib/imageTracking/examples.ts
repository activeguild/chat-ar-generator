import type { Lp, LpBlock } from '../ar360/config';
import type { ImageTrackingConfig, ImageTrackingPart } from './config';

export const IMAGE_EXAMPLE_IDS = ['festivalPoster', 'cakeMenu', 'seaCard'] as const;
export type ImageExampleId = (typeof IMAGE_EXAMPLE_IDS)[number];

/** トップの「例から始める」で選ぶ、完成した画像トラッキング AR の設定。名前は設定の title を使う */
export type ImageExample = {
  id: ImageExampleId;
  /** 向いている使いみち（例の名前の下に出す） */
  use: string;
  config: ImageTrackingConfig;
};

/** 見本のかざす画像の、assets/examples/ での名前 */
export const exampleTargetFile = (id: ImageExampleId): string => `${id}.jpg`;

// 新しいプロジェクトに 1 枚目として保存するときの名前（projectService.ts の saveTarget が付ける）
const TARGET = { file: 'image-1.jpg', showOnPc: true };

const lp = (
  colors: Pick<Lp, 'background' | 'textColor' | 'buttonColor' | 'buttonTextColor'>,
  heading: string,
  text: string,
  button: string,
): Lp => {
  const blocks: LpBlock[] = [
    { type: 'heading', text: heading, size: 'large' },
    { type: 'text', text },
    { type: 'spacer', size: 'small' },
    { type: 'button', text: button },
    { type: 'spacer', size: 'small' },
    { type: 'howTo' },
  ];
  return {
    align: 'center',
    verticalPosition: 'center',
    ...colors,
    font: 'rounded',
    buttonRadius: 'pill',
    blocks,
  };
};

const FISH = { type: 'shape', shape: 'fish', spin: false, tilt: 60, appear: 'pop' } as const;

const fish = (
  color: string,
  at: Pick<ImageTrackingPart, 'x' | 'y' | 'z' | 'size' | 'delay'>,
  orbit: 'slow' | 'normal',
): ImageTrackingPart => ({ ...FISH, color, ...at, orbit });

/**
 * 文言は利用者が決めること（日付・場所・値段・実在の名前）を書かない（docs/specs/start-from-example.md の R5 と同じ）。
 * かざす画像（assets/examples/<id>.jpg）はこのリポジトリで描いた絵。
 * 見た目を変えたら public/examples/<id>.jpg を撮り直す
 */
export const IMAGE_EXAMPLES: ImageExample[] = [
  {
    id: 'festivalPoster',
    use: 'お祭り・イベントの告知',
    config: {
      arType: 'imageTracking',
      preset: 'fireworks',
      title: '花火の上がるポスター',
      description: 'お祭りのポスターにかざすと、花火が上がる AR です',
      target: TARGET,
      parts: [
        {
          type: 'text',
          text: '夏まつりへようこそ',
          color: '#FFD84D',
          x: 0,
          y: 0.72,
          z: 0.24,
          size: 1.2,
          tilt: 40,
          appear: 'pop',
          motion: 'float',
        },
      ],
      features: {
        fireworks: true,
        foundLight: 'frame',
        ambient: { type: 'lanterns', colors: ['#FFB347', '#FF8A3D'], amount: 'few' },
        tapSound: 'drum',
        ambientSound: 'insects',
      },
      lp: lp(
        {
          background: { type: 'gradient', from: '#141A4A', to: '#5A2F74' },
          textColor: '#FFFFFF',
          buttonColor: '#FFD84D',
          buttonTextColor: '#14213D',
        },
        '花火の上がるポスター',
        'お祭りのポスターにスマホをかざすと、花火が上がります。',
        '花火を見る',
      ),
      ui: { sound: 'bottom' },
    },
  },
  {
    id: 'cakeMenu',
    use: 'お店のメニュー・商品の紹介',
    config: {
      arType: 'imageTracking',
      preset: 'popOut',
      title: 'ケーキが飛び出すメニュー',
      description: 'メニューにかざすと、ケーキが立体で飛び出す AR です',
      target: TARGET,
      parts: [
        {
          type: 'shape',
          shape: 'cake',
          color: '#9A5230',
          spin: true,
          x: 0,
          y: 0.02,
          z: 0.05,
          size: 0.46,
          tilt: 60,
          appear: 'drop',
          info: {
            heading: 'いちごのケーキ',
            text: '押すと出る説明です。素材や味、作り手のこだわりを、ここで紹介できます。',
          },
        },
        {
          type: 'text',
          text: '本日のおすすめ',
          color: '#D7265E',
          x: 0,
          y: 0.78,
          z: 0.28,
          size: 0.9,
          tilt: 40,
          appear: 'pop',
          delay: 0.6,
          motion: 'pulse',
        },
      ],
      features: {
        fireworks: false,
        foundLight: 'sweep',
        ambient: { type: 'hearts', colors: ['#FF6F91', '#FFB3C7'], amount: 'few' },
        tapSound: 'bell',
      },
      lp: lp(
        {
          background: { type: 'gradient', from: '#FFF4E2', to: '#FFD9DF' },
          textColor: '#5A2C1E',
          buttonColor: '#C22A53',
          buttonTextColor: '#FFFFFF',
        },
        'ケーキが飛び出すメニュー',
        'メニューにスマホをかざすと、ケーキが立体で現れます。',
        'ケーキを見る',
      ),
      ui: { sound: 'bottom' },
    },
  },
  {
    id: 'seaCard',
    use: '図鑑・観光・子ども向けの体験',
    config: {
      arType: 'imageTracking',
      preset: 'popOut',
      title: '魚が泳ぎ出すカード',
      description: '海の絵のカードにかざすと、魚が泳ぎ出す AR です',
      target: TARGET,
      parts: [
        fish('#FF8A2B', { x: 0.4, y: 0, z: 0.2, size: 0.38 }, 'normal'),
        fish('#FF6FA3', { x: -0.42, y: 0, z: 0.4, size: 0.3, delay: 0.3 }, 'normal'),
        fish('#FFD23F', { x: 0, y: 0.62, z: 0.28, size: 0.32, delay: 0.6 }, 'slow'),
      ],
      features: {
        fireworks: false,
        foundLight: 'ripple',
        ambient: { type: 'bubbles', colors: ['#FFFFFF', '#BFF3FF'], amount: 'normal' },
        tapSound: 'water',
        ambientSound: 'underwater',
      },
      lp: lp(
        {
          background: { type: 'gradient', from: '#0A3F73', to: '#12708F' },
          textColor: '#FFFFFF',
          buttonColor: '#FFD23F',
          buttonTextColor: '#14213D',
        },
        '魚が泳ぎ出すカード',
        '海の絵にスマホをかざすと、魚が絵の上を泳ぎ出します。',
        '海をのぞく',
      ),
      ui: { sound: 'bottom' },
    },
  },
];

export const imageExample = (id: ImageExampleId): ImageExample =>
  IMAGE_EXAMPLES.find((e) => e.id === id) as ImageExample;
