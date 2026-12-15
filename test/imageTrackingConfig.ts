import type { ImageTrackingConfig } from '../src/lib/imageTracking/config';

const at = { x: 0, y: 0, z: 0, size: 1, tilt: 0, appear: 'fade' } as const;

/** 画像トラッキングのテストの設定（動くポスター: 動画を画像に重ね、終わったら解説カードを出す） */
export const itConfig: ImageTrackingConfig = {
  arType: 'imageTracking',
  preset: 'moviePoster',
  title: '新商品のポスター',
  description: '',
  target: { file: 'image-1.jpg' },
  parts: [
    { type: 'video', file: 'video-1.mp4', fitImage: true, loop: false, ...at, appear: 'instant' },
    {
      type: 'card',
      heading: '新発売',
      text: '詳しくはこちら',
      links: [{ label: '詳しく見る', url: 'https://example.com/product' }],
      color: '#FFFFFF',
      textColor: '#14213D',
      ...at,
      y: -0.8,
      size: 0.8,
      afterVideo: true,
    },
  ],
  features: { fireworks: false, ambient: { type: 'none' } },
  lp: {
    align: 'center',
    verticalPosition: 'center',
    background: { type: 'solid', color: '#FBF7EF' },
    textColor: '#14213D',
    buttonColor: '#F2A541',
    buttonTextColor: '#14213D',
    font: 'gothic',
    buttonRadius: 'rounded',
    blocks: [
      { type: 'heading', text: 'ポスターにかざそう', size: 'large' },
      { type: 'button', text: '始める' },
    ],
  },
  ui: { sound: 'bottom' },
};
