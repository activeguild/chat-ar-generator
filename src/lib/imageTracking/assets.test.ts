import { describe, expect, it } from 'vitest';
import { itConfig } from '../../../test/imageTrackingConfig';
import type { UploadedImage, UploadedMedia } from '../projects/types';
import { checkImageTrackingAssets, imageTrackingFiles, targetUpload } from './assets';
import type { ImageTrackingConfig, ImageTrackingPart } from './config';

const at = { x: 0, y: 0, z: 0, size: 0.5, tilt: 0, appear: 'pop' } as const;
const target: UploadedImage = {
  file: 'image-1.jpg',
  width: 1200,
  height: 1600,
  bytes: 1000,
  target: { features: 900 },
};
const small = (file: string): UploadedImage => ({ file, width: 800, height: 600, bytes: 1000 });
const video: UploadedMedia = { file: 'video-1.mp4', kind: 'video', bytes: 1000, seconds: 30 };
const audio: UploadedMedia = { file: 'audio-1.mp3', kind: 'audio', bytes: 1000, seconds: 5 };
type Character = Extract<ImageTrackingPart, { type: 'character' }>;
const chara = (extra: Partial<Character> = {}): Character => ({
  type: 'character',
  media: 'image',
  file: 'image-3.png',
  lines: ['こんにちは'],
  voice: 'audio-1.mp3',
  ...at,
  ...extra,
});
const withParts = (parts: ImageTrackingPart[]): ImageTrackingConfig => ({ ...itConfig, parts });

describe('LP の写真の並びの画像（lp-photos.md の R1）', () => {
  const photos = ['image-5.jpg', 'image-6.jpg'].map((file) => ({ file, caption: '' }));
  const config: ImageTrackingConfig = {
    ...withParts([]),
    lp: { ...itConfig.lp, blocks: [...itConfig.lp.blocks, { type: 'photos', photos }] },
  };

  it('書き出すフォルダに入れ、アップロードされていなければ断る', () => {
    expect(imageTrackingFiles(config)).toEqual(
      expect.arrayContaining(['image-5.jpg', 'image-6.jpg']),
    );
    expect(checkImageTrackingAssets(config, [target, small('image-5.jpg')], [])).toEqual([
      expect.stringContaining('image-6.jpg はアップロードされていません'),
    ]);
  });
});

describe('説明の写真（info-photo.md の R1・R8）', () => {
  const info = { heading: '工場', text: '' };
  const shape = { type: 'shape', shape: 'heart', color: '#FF0000', spin: false, ...at } as const;
  const config = withParts([
    { ...shape, info: { ...info, photo: 'image-5.jpg' } },
    { type: 'image', file: 'image-2.png', ...at, info: { ...info, photo: 'image-6.jpg' } },
    { type: 'text', text: 'a', color: '#000000', ...at, info: { ...info, photo: '' } },
    { ...shape, info },
    { ...shape, info: null },
  ] as ImageTrackingPart[]);

  it('書き出すフォルダに入れ、アップロードされていなければ断る', () => {
    const files = imageTrackingFiles(config);
    expect(files).toEqual(expect.arrayContaining(['image-5.jpg', 'image-2.png', 'image-6.jpg']));
    expect(files).not.toContain('');
    const huge = { ...small('image-5.jpg'), width: 6000, height: 3000 };
    const uploads = [target, small('image-2.png'), huge];
    expect(checkImageTrackingAssets(config, uploads, [])).toEqual([
      expect.stringMatching(/^部品・LP の画像 image-5.jpg は 5 MB 以下・4096×4096 画素以下/),
      '部品・LP の画像 image-6.jpg はアップロードされていません',
    ]);
  });
});

describe('imageTrackingFiles', () => {
  it('かざす画像と、作った認識用・案内用の画像、LP・部品の画像、動画・声を重ねずに並べる', () => {
    const config: ImageTrackingConfig = {
      ...withParts([
        ...itConfig.parts,
        { type: 'image', file: 'image-2.png', ...at },
        {
          type: 'card',
          heading: 'h',
          text: '',
          file: 'image-2.png',
          links: [],
          color: '#000000',
          textColor: '#FFFFFF',
          ...at,
        },
        chara(),
      ]),
      lp: {
        ...itConfig.lp,
        background: { type: 'image', file: 'image-4.jpg', dim: 0.3 },
        blocks: [...itConfig.lp.blocks, { type: 'logo', file: 'image-4.jpg', alt: '' }],
      },
    };
    expect(imageTrackingFiles(config)).toEqual([
      'image-1.jpg',
      'image-1-target.png',
      'image-1-guide.png',
      'image-4.jpg',
      'image-2.png',
      'image-3.png',
      'video-1.mp4',
      'audio-1.mp3',
    ]);
  });

  it('グリーンバックのキャラクターは動画として数える', () => {
    const config = withParts([
      chara({ media: 'greenScreen', file: 'video-2.mp4', lines: [], voice: undefined }),
    ]);
    expect(imageTrackingFiles(config)).toEqual([
      'image-1.jpg',
      'image-1-target.png',
      'image-1-guide.png',
      'video-2.mp4',
    ]);
  });
});

describe('ページ送り・ナレーションのファイル', () => {
  const config = withParts([
    { type: 'slides', files: ['image-2.png', 'image-5.jpg', 'image-2.png'], ...at },
    { type: 'narration', file: 'audio-2.mp3', ...at },
  ]);

  it('ページ送りの画像とナレーションの音声を、重ねずに並べる', () => {
    expect(imageTrackingFiles(config)).toEqual([
      'image-1.jpg',
      'image-1-target.png',
      'image-1-guide.png',
      'image-2.png',
      'image-5.jpg',
      'audio-2.mp3',
    ]);
  });

  it('アップロードしていないページの画像・音声、上限を超えるページの画像を断る', () => {
    const narration: UploadedMedia = { ...audio, file: 'audio-2.mp3' };
    const uploads = [target, small('image-2.png'), small('image-5.jpg')];
    expect(checkImageTrackingAssets(config, uploads, [narration])).toEqual([]);
    expect(checkImageTrackingAssets(config, [target, small('image-2.png')], [audio])).toEqual([
      '部品・LP の画像 image-5.jpg はアップロードされていません',
      '声 audio-2.mp3 はアップロードされていません',
    ]);
    const big = { ...small('image-5.jpg'), bytes: 6 * 1024 * 1024 };
    expect(
      checkImageTrackingAssets(config, [target, small('image-2.png'), big], [narration]),
    ).toEqual([
      '部品・LP の画像 image-5.jpg は 5 MB 以下・4096×4096 画素以下にしてください（この画像は 800×600・6.0 MB）',
    ]);
  });
});

describe('checkImageTrackingAssets', () => {
  it('すべてそろっていれば誤りなし', () => {
    const config = withParts([
      ...itConfig.parts,
      { type: 'image', file: 'image-2.png', ...at },
      chara(),
    ]);
    expect(
      checkImageTrackingAssets(
        config,
        [target, small('image-2.png'), small('image-3.png')],
        [video, audio],
      ),
    ).toEqual([]);
  });

  it('かざす画像が無い・かざす画像のカードで上げていないものを断る', () => {
    expect(checkImageTrackingAssets(itConfig, [], [video])).toEqual([
      'かざす画像 image-1.jpg はアップロードされていません',
    ]);
    expect(checkImageTrackingAssets(itConfig, [small('image-1.jpg')], [video])).toEqual([
      'image-1.jpg はかざす画像のカードでアップロードした画像ではありません。かざす画像のカード（purpose: target）でアップロードしてもらってください',
    ]);
  });

  it('部品・LP の画像は LP と同じ上限で確かめる', () => {
    const big = { ...small('image-2.png'), bytes: 6 * 1024 * 1024 };
    const config = withParts([
      ...itConfig.parts,
      { type: 'image', file: 'image-2.png', ...at },
      chara(),
    ]);
    expect(checkImageTrackingAssets(config, [target, big], [video, audio])).toEqual([
      '部品・LP の画像 image-2.png は 5 MB 以下・4096×4096 画素以下にしてください（この画像は 800×600・6.0 MB）',
      '部品・LP の画像 image-3.png はアップロードされていません',
    ]);
  });

  it('動画・声が無いものを断る（種類の違うものも無いとみなす）', () => {
    const config = withParts([...itConfig.parts, chara()]);
    expect(
      checkImageTrackingAssets(
        config,
        [target, small('image-3.png')],
        [{ ...audio, file: 'video-1.mp4' } as UploadedMedia],
      ),
    ).toEqual([
      '動画 video-1.mp4 はアップロードされていません',
      '声 audio-1.mp3 はアップロードされていません',
    ]);
  });
});

describe('targetUpload', () => {
  it('設定が指すかざす画像を返し、無ければ例外にする', () => {
    const image = {
      file: 'image-1.jpg',
      width: 600,
      height: 800,
      bytes: 1,
      target: { features: 300 },
    };
    const other = { file: 'image-2.jpg', width: 600, height: 800, bytes: 1 };
    expect(targetUpload(itConfig, [other, image])).toBe(image);
    expect(() => targetUpload(itConfig, [other])).toThrow('かざす画像 image-1.jpg がありません');
  });
});
