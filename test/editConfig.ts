import type { Ar360Config } from '../src/lib/ar360/config';

/** 編集画面のテストの設定（並べ方は ring・オブジェクト 4 個・LP は見出し・文・ボタン） */
export const editConfig: Ar360Config = {
  title: '夜の森',
  description: '',
  background: { type: 'image', file: 'image-1.jpg' },
  objects: [
    { shape: 'box', color: '#FF0000', label: 'A' },
    { shape: 'cone', color: '#00FF00', label: '', scale: 2, height: 1 },
    { shape: 'sphere', color: '#0000FF', label: 'C' },
    { shape: 'torus', color: '#FFFFFF', label: 'D' },
  ],
  layout: { type: 'ring', distance: 6 },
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
      { type: 'heading', text: '夜の森', size: 'large' },
      { type: 'text', text: '本文' },
      { type: 'button', text: '始める' },
    ],
  },
  ui: {
    compass: 'none',
    viewToggle: 'none',
    sound: 'none',
    recenter: 'none',
    counter: 'none',
    reticle: false,
  },
  features: { findGame: false, spatialAudio: false, fireworks: false, walking: false },
};

export const editUploads = [
  { file: 'image-1.jpg', width: 8192, height: 4096, bytes: 9_000_000 },
  { file: 'image-2.png', width: 512, height: 512, bytes: 1000 },
];
