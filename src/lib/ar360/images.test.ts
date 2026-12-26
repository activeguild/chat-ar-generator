import { describe, expect, it } from 'vitest';
import type { UploadedImage } from '../projects/types';
import type { Ar360Config, LpBlock } from './config';
import { checkImages, imageFiles, LP_IMAGE_LIMITS, UPLOAD_LIMITS, withinLimits } from './images';

const MB = 1024 * 1024;

const base = {
  background: { type: 'scene', scene: 'beach-day' },
  objects: [],
  lp: { background: { type: 'solid', color: '#000000' }, blocks: [{ type: 'button', text: 'a' }] },
} as unknown as Ar360Config;

const config = (patch: {
  background?: object;
  lpBackground?: object;
  blocks?: LpBlock[];
}): Ar360Config =>
  ({
    ...base,
    background: patch.background ?? base.background,
    lp: {
      ...base.lp,
      background: patch.lpBackground ?? base.lp.background,
      blocks: [...(patch.blocks ?? []), { type: 'button', text: 'a' }],
    },
  }) as Ar360Config;

const image = (file: string, width = 1000, height = 500, bytes = MB): UploadedImage => ({
  file,
  width,
  height,
  bytes,
});

const lpImage = (file: string): LpBlock => ({
  type: 'image',
  file,
  width: 'full',
  rounded: false,
  alt: '',
});

describe('上限', () => {
  it('アップロードは 10 MB・8192×4096、LP の画像は 5 MB・4096×4096', () => {
    expect(UPLOAD_LIMITS).toEqual({ bytes: 10 * MB, width: 8192, height: 4096 });
    expect(LP_IMAGE_LIMITS).toEqual({ bytes: 5 * MB, width: 4096, height: 4096 });
  });

  it.each([
    [image('image-1.png', 4096, 4096, 5 * MB), true],
    [image('image-1.png', 4097, 100, MB), false],
    [image('image-1.png', 100, 4097, MB), false],
    [image('image-1.png', 100, 100, 5 * MB + 1), false],
  ])('%o が LP の上限に収まるかは %s', (img, ok) => {
    expect(withinLimits(img, LP_IMAGE_LIMITS)).toBe(ok);
  });
});

describe('写真の並びの画像（lp-photos.md の R1）', () => {
  const photos = {
    type: 'photos' as const,
    photos: ['image-4.jpg', 'image-5.png', 'image-4.jpg'].map((file) => ({ file, caption: '' })),
  };
  const withPhotos = config({ blocks: [photos] });

  it('書き出すフォルダに、1 枚ずつ重ねずに入れる', () => {
    expect(imageFiles(withPhotos)).toEqual(['image-4.jpg', 'image-5.png']);
  });

  it('アップロードされていない写真・上限を超えた写真は断る', () => {
    const big = { file: 'image-5.png', width: 4097, height: 10, bytes: 1000 };
    expect(checkImages(withPhotos, [big])).toEqual([
      'LP の画像 image-4.jpg はアップロードされていません',
      'LP の画像 image-5.png は 5 MB 以下・4096×4096 画素以下にしてください（この画像は 4097×10・0.0 MB）',
    ]);
  });
});

describe('説明の写真（info-photo.md の R1・R8）', () => {
  const withInfo = (...photos: (string | undefined)[]) =>
    ({
      ...config({}),
      objects: [{}, { info: null }, ...photos.map((photo) => ({ info: { photo } }))],
    }) as unknown as Ar360Config;

  it('書き出すフォルダに、重ねずに入れる。写真の無い説明・空の文字は入れない', () => {
    const files = ['image-1.jpg', undefined, '', 'image-2.png', 'image-1.jpg'];
    expect(imageFiles(withInfo(...files))).toEqual(['image-1.jpg', 'image-2.png']);
  });

  it('アップロードされていない写真・LP の上限を超えた写真は断る', () => {
    expect(checkImages(withInfo('image-1.jpg'), [image('image-1.jpg', 4096, 4096)])).toEqual([]);
    expect(
      checkImages(withInfo('image-9.jpg', 'image-2.jpg'), [image('image-2.jpg', 6000, 3000)]),
    ).toEqual([
      '説明の写真 image-9.jpg はアップロードされていません',
      '説明の写真 image-2.jpg は 5 MB 以下・4096×4096 画素以下にしてください（この画像は 6000×3000・1.0 MB）',
    ]);
  });
});

describe('imageFiles', () => {
  it('設定が指す画像を、重ねずに並べる', () => {
    expect(imageFiles(config({}))).toEqual([]);
    expect(
      imageFiles(
        config({
          background: { type: 'image', file: 'image-1.jpg' },
          lpBackground: { type: 'image', file: 'image-2.png', dim: 0.3 },
          blocks: [
            lpImage('image-3.jpg'),
            { type: 'logo', file: 'image-1.jpg', alt: '' },
            { type: 'howTo' },
          ],
        }),
      ),
    ).toEqual(['image-1.jpg', 'image-2.png', 'image-3.jpg']);
  });
});

describe('checkImages', () => {
  it('アップロード済みで上限内なら誤りなし', () => {
    const uploads = [image('image-1.jpg', 8192, 4096, 10 * MB), image('image-2.png')];
    expect(
      checkImages(
        config({
          background: { type: 'image', file: 'image-1.jpg' },
          lpBackground: { type: 'image', file: 'image-2.png', dim: 0 },
          blocks: [lpImage('image-2.png'), { type: 'logo', file: 'image-2.png', alt: '' }],
        }),
        uploads,
      ),
    ).toEqual([]);
  });

  it('アップロードしていない画像を指すと、用途ごとに返す', () => {
    expect(
      checkImages(
        config({
          background: { type: 'image', file: 'image-1.jpg' },
          lpBackground: { type: 'image', file: 'image-2.png', dim: 0 },
          blocks: [lpImage('image-3.jpg'), { type: 'logo', file: 'image-4.png', alt: '' }],
        }),
        [],
      ),
    ).toEqual([
      '背景の画像 image-1.jpg はアップロードされていません',
      'LP の画像 image-2.png はアップロードされていません',
      'LP の画像 image-3.jpg はアップロードされていません',
      'LP の画像 image-4.png はアップロードされていません',
    ]);
  });

  it('LP に使う画像は LP の上限を超えると返す（360 度背景は超えてよい）', () => {
    const big = image('image-1.jpg', 8192, 4096, 6 * MB);
    const message =
      'LP の画像 image-1.jpg は 5 MB 以下・4096×4096 画素以下にしてください（この画像は 8192×4096・6.0 MB）';
    expect(
      checkImages(config({ background: { type: 'image', file: 'image-1.jpg' } }), [big]),
    ).toEqual([]);
    expect(checkImages(config({ blocks: [lpImage('image-1.jpg')] }), [big])).toEqual([message]);
    expect(
      checkImages(config({ blocks: [{ type: 'logo', file: 'image-1.jpg', alt: '' }] }), [big]),
    ).toEqual([message]);
    expect(
      checkImages(config({ lpBackground: { type: 'image', file: 'image-1.jpg', dim: 0 } }), [big]),
    ).toEqual([message]);
  });

  it('同じ画像を LP で何度使っても 1 回だけ返す', () => {
    expect(
      checkImages(config({ blocks: [lpImage('image-9.jpg'), lpImage('image-9.jpg')] }), []),
    ).toEqual(['LP の画像 image-9.jpg はアップロードされていません']);
  });
});
