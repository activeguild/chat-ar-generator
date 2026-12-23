import { describe, expect, it } from 'vitest';
import { itConfig } from '../../../test/imageTrackingConfig';
import type { UploadedImage, UploadedMedia } from '../projects/types';
import { type ImageTrackingConfig, type ImageTrackingPart, MAX_PARTS } from './config';
import {
  addPart,
  applyTransform,
  canAddPart,
  canDuplicatePart,
  duplicatePart,
  newPart,
  PART_NAMES,
  partName,
  previewImageTracking,
  removePart,
  setPart,
  transformPart,
} from './editing';

const image = (file: string, bytes = 1000): UploadedImage => ({
  file,
  width: 800,
  height: 600,
  bytes,
});
const video = (file: string): UploadedMedia => ({ file, kind: 'video', bytes: 100, seconds: 5 });
const audio = (file: string): UploadedMedia => ({ file, kind: 'audio', bytes: 100, seconds: 5 });

const placed = { x: 0, y: 0, z: 0, size: 0.5, tilt: 90, appear: 'fade' } as const;

const text = (t: string): ImageTrackingPart => ({
  type: 'text',
  text: t,
  color: '#14213D',
  ...placed,
});

describe('partName', () => {
  it('番号と、文字・見出し・文言があればそれ、無ければ種類の名前', () => {
    expect(partName(text('新発売'), 0)).toBe('1. 新発売');
    expect(partName(text(''), 1)).toBe('2. 文字');
    expect(partName(itConfig.parts[1] as ImageTrackingPart, 1)).toBe('2. 新発売');
    expect(partName(itConfig.parts[0] as ImageTrackingPart, 0)).toBe('1. 動画');
    const link = newPart('link', [], []) as ImageTrackingPart;
    expect(partName(link, 2)).toBe('3. 詳しく見る');
    expect(partName({ ...link, label: '' } as ImageTrackingPart, 2)).toBe('3. リンクのボタン');
    expect(
      partName(
        { ...(itConfig.parts[1] as ImageTrackingPart), heading: '' } as ImageTrackingPart,
        0,
      ),
    ).toBe('1. 解説カード');
    expect(partName(newPart('shape', [], []) as ImageTrackingPart, 0)).toBe('1. 3D の形');
  });

  it('9 種類すべてに名前がある', () => {
    expect(Object.values(PART_NAMES)).toEqual([
      '動画',
      '画像',
      '3D の形',
      '文字',
      '解説カード',
      'キャラクター',
      'リンクのボタン',
      'ページ送り',
      'ナレーション',
    ]);
    expect(partName({ type: 'narration', file: 'audio-1.mp3', ...placed }, 0)).toBe(
      '1. ナレーション',
    );
  });
});

describe('newPart', () => {
  it('画像の中央に立てて、ふわっと出る形で作る（決定 54・55）', () => {
    expect(newPart('shape', [], [])).toEqual({
      type: 'shape',
      shape: 'box',
      color: '#2E6BE5',
      spin: true,
      ...placed,
    });
    expect(newPart('text', [], [])).toEqual({
      type: 'text',
      text: 'テキスト',
      color: '#14213D',
      ...placed,
    });
    expect(newPart('card', [], [])).toEqual({
      type: 'card',
      heading: '見出し',
      text: '',
      links: [],
      color: '#FFFFFF',
      textColor: '#14213D',
      ...placed,
    });
    expect(newPart('link', [], [])).toEqual({
      type: 'link',
      label: '詳しく見る',
      url: '',
      color: '#2E6BE5',
      textColor: '#FFFFFF',
      ...placed,
    });
  });

  it('動画はいちばん新しい動画を、画像にぴったり重ねてくり返さずに流す', () => {
    expect(
      newPart('video', [], [video('video-1.mp4'), audio('audio-1.mp3'), video('video-2.mp4')]),
    ).toEqual({
      type: 'video',
      file: 'video-2.mp4',
      fitImage: true,
      loop: false,
      ...placed,
    });
    expect(newPart('video', [], [audio('audio-1.mp3')])).toBeNull();
  });

  it('画像は LP の上限に入るいちばん新しい画像を使う', () => {
    const big = image('image-3.jpg', 6 * 1024 * 1024);
    expect(newPart('image', [image('image-1.jpg'), image('image-2.png'), big], [])).toEqual({
      type: 'image',
      file: 'image-2.png',
      ...placed,
    });
    expect(newPart('image', [big], [])).toBeNull();
  });

  it('キャラクターは画像があれば透過 PNG（吹き出し 1 つ）、無ければグリーンバックの動画で作る', () => {
    expect(newPart('character', [image('image-1.png')], [video('video-1.mp4')])).toEqual({
      type: 'character',
      media: 'image',
      file: 'image-1.png',
      lines: ['こんにちは'],
      ...placed,
    });
    expect(newPart('character', [], [video('video-1.mp4')])).toEqual({
      type: 'character',
      media: 'greenScreen',
      file: 'video-1.mp4',
      lines: [],
      ...placed,
    });
    expect(newPart('character', [], [])).toBeNull();
  });
});

describe('newPart（ページ送り・ナレーション。決定 78）', () => {
  it('ページ送りは、使える画像の新しい 2 枚を古い順に入れる。2 枚に満たなければ足せない', () => {
    const big = { ...image('image-9.jpg'), bytes: 6 * 1024 * 1024 };
    const uploads = [image('image-1.jpg'), image('image-2.png'), image('image-3.jpg'), big];
    expect(newPart('slides', uploads, [])).toEqual({
      type: 'slides',
      files: ['image-2.png', 'image-3.jpg'],
      ...placed,
    });
    expect(newPart('slides', [image('image-1.jpg'), big], [])).toBeNull();
    expect(newPart('slides', [], [])).toBeNull();
  });

  it('ナレーションはいちばん新しい音声を使う。音声が無ければ足せない', () => {
    const media = [audio('audio-1.mp3'), video('video-1.mp4'), audio('audio-2.mp3')];
    expect(newPart('narration', [], media)).toEqual({
      type: 'narration',
      file: 'audio-2.mp3',
      ...placed,
    });
    expect(newPart('narration', [], [video('video-1.mp4')])).toBeNull();
  });
});

describe('canAddPart', () => {
  it('ページ送りとナレーションは 1 つまで。音のボタンはナレーションを足すと下に出る', () => {
    const assets = {
      uploads: [image('image-1.jpg'), image('image-2.png')],
      media: [audio('audio-1.mp3')],
    };
    const base: ImageTrackingConfig = { ...itConfig, parts: [text('a')], ui: { sound: 'none' } };
    expect(canAddPart(base, 'slides', assets)).toBe(true);
    expect(canAddPart(base, 'narration', assets)).toBe(true);
    const withSlides = addPart(base, newPart('slides', assets.uploads, []) as ImageTrackingPart);
    expect(canAddPart(withSlides, 'slides', assets)).toBe(false);
    expect(withSlides.ui.sound).toBe('none');
    const withNarration = addPart(
      withSlides,
      newPart('narration', [], assets.media) as ImageTrackingPart,
    );
    expect(canAddPart(withNarration, 'narration', assets)).toBe(false);
    expect(withNarration.ui.sound).toBe('bottom');
    expect(removePart(withNarration, 2).ui.sound).toBe('none');
  });

  const none = { uploads: [], media: [] };
  it('形・文字・カード・リンクはいつでも足せる', () => {
    for (const type of ['shape', 'text', 'card', 'link'] as const) {
      expect(canAddPart(itConfig, type, none)).toBe(true);
    }
  });

  it('動画とキャラクターは 1 つまで', () => {
    const assets = { uploads: [image('image-1.png')], media: [video('video-2.mp4')] };
    expect(canAddPart(itConfig, 'video', assets)).toBe(false);
    const noVideo = { ...itConfig, parts: [text('a')] };
    expect(canAddPart(noVideo, 'video', assets)).toBe(true);
    expect(canAddPart(noVideo, 'character', assets)).toBe(true);
    const withCharacter = addPart(
      noVideo,
      newPart('character', assets.uploads, []) as ImageTrackingPart,
    );
    expect(canAddPart(withCharacter, 'character', assets)).toBe(false);
  });

  it('リンクのボタンは、リンク（ボタンとカードのリンクの合計）が 3 個に達したら足せない', () => {
    const link = newPart('link', [], []) as ImageTrackingPart;
    const card = {
      ...(newPart('card', [], []) as Extract<ImageTrackingPart, { type: 'card' }>),
      links: [{ label: 'a', url: 'https://example.com/a' }],
    };
    const two = { ...itConfig, parts: [card, link] };
    expect(canAddPart(two, 'link', none)).toBe(true);
    const three = addPart(two, link);
    expect(canAddPart(three, 'link', none)).toBe(false);
    // ほかの種類は足せる
    expect(canAddPart(three, 'text', none)).toBe(true);
  });

  it('素材が無い種類は足せない', () => {
    const noVideo = { ...itConfig, parts: [text('a')] };
    expect(canAddPart(noVideo, 'video', none)).toBe(false);
    expect(canAddPart(noVideo, 'image', none)).toBe(false);
    expect(canAddPart(noVideo, 'character', none)).toBe(false);
    expect(canAddPart(noVideo, 'image', { uploads: [image('image-1.png')], media: [] })).toBe(true);
  });

  it('部品が 20 個あると何も足せない（19 個なら足せる）', () => {
    const many = (n: number) => ({
      ...itConfig,
      parts: Array.from({ length: n }, () => text('a')),
    });
    expect(MAX_PARTS).toBe(20);
    expect(canAddPart(many(19), 'text', none)).toBe(true);
    expect(canAddPart(many(20), 'text', none)).toBe(false);
  });
});

describe('addPart / removePart / setPart', () => {
  it('足した部品は最後に入る', () => {
    const next = addPart(itConfig, text('a'));
    expect(next.parts).toHaveLength(3);
    expect(next.parts[2]).toEqual(text('a'));
    expect(itConfig.parts).toHaveLength(2);
  });

  it('消すとその部品だけが外れる。動画を消したら、動画の後に出す印も外す', () => {
    const withText = addPart(itConfig, { ...text('a'), afterVideo: true });
    expect(removePart(withText, 2).parts).toEqual(itConfig.parts);
    const removed = removePart(withText, 0);
    expect(removed.parts).toHaveLength(2);
    expect(removed.parts.every((p) => p.afterVideo === undefined)).toBe(true);
    expect(removed.parts[0]).toMatchObject({ type: 'card', heading: '新発売' });
  });

  it('消して音の出る部品が無くなったら、音のボタンを「出さない」にする（決定 57）', () => {
    expect(removePart(itConfig, 0).ui.sound).toBe('none');
    // 声のあるキャラクターが残れば、音のボタンはそのまま
    const voiced: ImageTrackingPart = {
      type: 'character',
      media: 'image',
      file: 'image-2.png',
      lines: ['こんにちは'],
      voice: 'audio-1.mp3',
      ...placed,
    };
    expect(removePart(addPart(itConfig, voiced), 0).ui.sound).toBe('bottom');
    // 音の出ない部品を消しても変えない
    expect(removePart(itConfig, 1).ui.sound).toBe('bottom');
  });

  it('消して「出さない」になった音のボタンは、音の出る部品を足し直すと下に戻る（決定 57）', () => {
    const removed = removePart(itConfig, 0);
    const readded = addPart(
      removed,
      newPart('video', [], [video('video-2.mp4')]) as ImageTrackingPart,
    );
    expect(readded.ui.sound).toBe('bottom');
    // 音の出ない部品を足しても「出さない」のまま
    expect(addPart(removed, text('a')).ui.sound).toBe('none');
    // 音の出る部品がもうあるときは、ユーザーが選んだ「出さない」を変えない
    const muted = { ...itConfig, ui: { sound: 'none' as const } };
    const withVoice = addPart(muted, {
      type: 'character',
      media: 'greenScreen',
      file: 'video-1.mp4',
      lines: [],
      ...placed,
    });
    expect(withVoice.ui.sound).toBe('none');
  });

  it('項目を変えて音の出る部品ができた・無くなったときも、音のボタンを合わせる（決定 57）', () => {
    const character: ImageTrackingPart = {
      type: 'character',
      media: 'image',
      file: 'image-2.png',
      lines: ['こんにちは'],
      ...placed,
    };
    const noVideo = removePart(addPart(itConfig, character), 0);
    expect(noVideo.ui.sound).toBe('none');
    // グリーンバックに替える・声を付けると、下に出す
    const green = setPart(noVideo, 1, { media: 'greenScreen', file: 'video-1.mp4', lines: [] });
    expect(green.ui.sound).toBe('bottom');
    const voiced = setPart(noVideo, 1, { voice: 'audio-1.mp3' });
    expect(voiced.ui.sound).toBe('bottom');
    // 声を外すと、出さないに戻す
    expect(setPart({ ...voiced, ui: { sound: 'top' } }, 1, { voice: undefined }).ui.sound).toBe(
      'none',
    );
    // 音に関係しない項目では変えない
    expect(setPart(noVideo, 1, { x: 0.3 }).ui.sound).toBe('none');
  });

  it('動画以外を消しても、動画の後に出す印は残る', () => {
    const withText = addPart(itConfig, text('a'));
    expect(removePart(withText, 2).parts[1]?.afterVideo).toBe(true);
  });

  it('setPart で undefined を渡した項目は消す（任意の項目を外す）', () => {
    const withImage = setPart(itConfig, 1, { file: 'image-2.png' });
    expect(withImage.parts[1]).toMatchObject({ file: 'image-2.png' });
    const removed = setPart(withImage, 1, { file: undefined });
    expect(Object.keys(removed.parts[1] as object)).not.toContain('file');
  });

  it('setPart は指定した部品の項目だけを変える', () => {
    const next = setPart(itConfig, 1, { heading: '新商品' });
    expect(next.parts[1]).toMatchObject({
      type: 'card',
      heading: '新商品',
      text: '詳しくはこちら',
    });
    expect(next.parts[0]).toBe(itConfig.parts[0]);
  });
});

describe('previewImageTracking（タップの演出）', () => {
  it('タップの演出の打っている途中の色を外す。全部が途中なら出さない', () => {
    const withTap = (colors: string[]): ImageTrackingConfig => ({
      ...itConfig,
      features: { ...itConfig.features, tap: { type: 'confetti', colors } },
    });
    expect(previewImageTracking(withTap(['#FF0000', '#00F'])).features.tap).toEqual({
      type: 'confetti',
      colors: ['#FF0000'],
    });
    expect(previewImageTracking(withTap(['#F'])).features.tap).toEqual({ type: 'none' });
    const ok = withTap(['#FF0000']);
    expect(previewImageTracking(ok)).toBe(ok);
    const none: ImageTrackingConfig = {
      ...itConfig,
      features: { ...itConfig.features, tap: { type: 'none' } },
    };
    expect(previewImageTracking(none)).toBe(none);
  });
});

describe('transformPart', () => {
  const config: ImageTrackingConfig = { ...itConfig, parts: [text('a')] };
  it('位置・大きさは 0.01、傾きは 1 度に丸める', () => {
    const next = transformPart(config, 0, {
      x: 0.12345,
      y: -0.456,
      z: 0.2049,
      size: 0.777,
      tilt: 44.6,
    });
    expect(next.parts[0]).toMatchObject({ x: 0.12, y: -0.46, z: 0.2, size: 0.78, tilt: 45 });
  });

  it('設定の範囲の外は端で止める', () => {
    const next = transformPart(config, 0, { x: 2, y: -1.6, z: -0.1, size: 3, tilt: 95 });
    expect(next.parts[0]).toMatchObject({ x: 1.5, y: -1.5, z: 0, size: 2, tilt: 90 });
    const low = transformPart(config, 0, { x: -2, y: 1.6, z: 1.2, size: 0.01, tilt: -5 });
    expect(low.parts[0]).toMatchObject({ x: -1.5, y: 1.5, z: 1, size: 0.05, tilt: 0 });
  });
});

describe('previewImageTracking', () => {
  it('正しい設定はそのまま返す', () => {
    expect(previewImageTracking(itConfig)).toBe(itConfig);
  });

  it('打っている途中の部品の色は灰色にして見せ、ほかの部品と項目はそのまま', () => {
    const config: ImageTrackingConfig = {
      ...itConfig,
      parts: [
        { ...text('a'), color: '#FF' } as ImageTrackingPart,
        {
          ...(newPart('link', [], []) as ImageTrackingPart),
          textColor: '#GG0000',
        } as ImageTrackingPart,
        text('b'),
      ],
    };
    const shown = previewImageTracking(config);
    expect(shown.parts[0]).toMatchObject({ text: 'a', color: '#888888' });
    expect(shown.parts[1]).toMatchObject({ color: '#2E6BE5', textColor: '#888888' });
    expect(shown.parts[2]).toBe(config.parts[2]);
  });

  it('周囲の演出の打っている途中の色も外す（360 度と同じ）', () => {
    const config: ImageTrackingConfig = {
      ...itConfig,
      features: {
        fireworks: false,
        ambient: { type: 'snow', colors: ['#FFFFFF', '#FF'], amount: 'normal' },
      },
    };
    expect(previewImageTracking(config).features.ambient).toEqual({
      type: 'snow',
      colors: ['#FFFFFF'],
      amount: 'normal',
    });
  });
});

describe('applyTransform', () => {
  const part = {
    ...text('a'),
    x: 0.125,
    y: -0.333,
    z: 0.1,
    size: 0.5,
    tilt: 30,
  } as ImageTrackingPart;
  const config: ImageTrackingConfig = { ...itConfig, parts: [part] };
  const same = { x: 0.125, y: -0.333, z: 0.1, size: 0.5, tilt: 30 };

  it('押しただけ（ほとんど動いていない）なら設定をそのまま返す', () => {
    expect(applyTransform(config, 0, same)).toBe(config);
    expect(
      applyTransform(config, 0, { x: 0.129, y: -0.329, z: 0.104, size: 0.504, tilt: 30.4 }),
    ).toBe(config);
  });

  it('動いた項目だけを丸めて変え、ほかの項目は元の値のまま', () => {
    const next = applyTransform(config, 0, { ...same, x: 0.3456 });
    expect(next.parts[0]).toMatchObject({ x: 0.35, y: -0.333, z: 0.1, size: 0.5, tilt: 30 });
    const turned = applyTransform(config, 0, { ...same, tilt: 95, size: 0.6 });
    expect(turned.parts[0]).toMatchObject({ x: 0.125, size: 0.6, tilt: 90 });
  });

  it('無い部品なら設定をそのまま返す', () => {
    expect(applyTransform(config, 3, same)).toBe(config);
  });
});

describe('canDuplicatePart / duplicatePart（editor-duplicate.md の R3・R5）', () => {
  const withParts = (...parts: ImageTrackingPart[]): ImageTrackingConfig => ({
    ...itConfig,
    parts,
  });
  const label = { ...text('a'), x: 0, y: 0.2, size: 0.5 } as ImageTrackingPart;
  const xs = (c: ImageTrackingConfig) => c.parts.map((p) => p.x);

  it('同じ設定の部品を最後に足し、幅 + 0.05 だけ右に置く', () => {
    const orbiting = { ...label, orbit: 'slow', delay: 2, z: 0.3 } as ImageTrackingPart;
    const base = withParts(orbiting, { ...label, y: -1 });
    expect(duplicatePart(base, 0).parts).toEqual([...base.parts, { ...orbiting, x: 0.55 }]);
  });

  it('ほぼ同じ場所に別の部品があれば、さらに右へずらす', () => {
    const once = duplicatePart(withParts(label), 0);
    expect(xs(duplicatePart(once, 0))).toEqual([0, 0.55, 1.1]);
    // 縦・横・奥行きのどれかが 0.1 離れていれば、空いているとみなす
    for (const other of [
      { x: 0.55, y: 0.3 },
      { x: 0.65, y: 0.2 },
      { x: 0.55, y: 0.2, z: 0.1 },
    ]) {
      const base = withParts(label, { ...label, ...other } as ImageTrackingPart);
      expect(duplicatePart(base, 0).parts[2]?.x).toBe(0.55);
    }
    const near = { ...label, x: 0.64, y: 0.29, z: 0.09 } as ImageTrackingPart;
    expect(duplicatePart(withParts(label, near), 0).parts[2]?.x).toBe(1.1);
  });

  it('右の範囲を超えるなら左に置く。左右どちらにも収まらなければ 0.1 だけずらす', () => {
    const at = (x: number, size: number) =>
      xs(duplicatePart(withParts({ ...label, x, size } as ImageTrackingPart), 0))[1];
    expect(at(0.95, 0.5)).toBe(1.5);
    expect(at(0.96, 0.5)).toBe(0.41);
    expect(at(1.2, 0.5)).toBe(0.65);
    expect(at(0, 2)).toBe(0.1);
    expect(at(-0.55, 2)).toBe(1.5);
    expect(at(1.5, 2)).toBe(-0.55);
    // 左右が別の部品で埋まっているとき
    const crowded = (x: number, ...others: number[]) =>
      xs(
        duplicatePart(
          withParts(
            ...([x, ...others].map((v) => ({ ...label, x: v, size: 2 })) as ImageTrackingPart[]),
          ),
          0,
        ),
      ).at(-1);
    expect(crowded(1.5, -0.55)).toBe(1.4);
    // 0.1 ずらした所も埋まっていれば、さらに 0.1 ずらす
    expect(crowded(0, 0.1)).toBe(0.2);
    expect(crowded(1.4, 1.5, -0.65)).toBe(1.3);
  });

  it('声だけの部品と、画像にぴったり重ねる動画は、場所を取らないとみなす', () => {
    const at = { x: 0.55, y: 0.2, z: 0, size: 0.5, tilt: 0, appear: 'fade' } as const;
    const video = (fitImage: boolean): ImageTrackingPart => ({
      type: 'video',
      file: 'video-1.mp4',
      fitImage,
      loop: false,
      ...at,
    });
    const next = (other: ImageTrackingPart) =>
      duplicatePart(withParts(label, other), 0).parts[2]?.x;
    expect(next({ type: 'narration', file: 'audio-1.mp3', ...at })).toBe(0.55);
    expect(next(video(true))).toBe(0.55);
    expect(next(video(false))).toBe(1.1);
  });

  it('すべての場所が埋まっていても、範囲の中に置く', () => {
    const wall = Array.from(
      { length: 18 },
      (_, i) =>
        ({ ...label, x: Math.round((-1.5 + i * 0.18) * 100) / 100, size: 2 }) as ImageTrackingPart,
    );
    const x = duplicatePart(
      withParts({ ...label, size: 2 } as ImageTrackingPart, ...wall),
      0,
    ).parts.at(-1)?.x;
    expect(x).toBe(-1.5);
  });

  it('大きさ・横の位置の欄が範囲外・空でも、隣に置く', () => {
    const at = (size: number) =>
      duplicatePart(withParts({ ...label, size } as ImageTrackingPart), 0);
    expect(at(-0.05).parts[1]).toMatchObject({ x: 0.1, size: -0.05 });
    expect(at(Number.NaN).parts[1]?.x).toBe(0.1);
    expect(at(9).parts[1]?.x).toBe(0.1);
    const from = (x: number) =>
      duplicatePart(withParts({ ...label, x } as ImageTrackingPart), 0).parts[1]?.x;
    expect(from(5)).toBe(0.95);
    expect(from(-5)).toBe(-0.95);
    expect(from(Number.NaN)).toBe(0.55);
  });

  it('動画・キャラクター・ページ送り・ナレーションと、20 個のとき・無い番号は複製できない', () => {
    expect(canDuplicatePart(itConfig, 0)).toBe(false);
    expect(duplicatePart(itConfig, 0)).toBe(itConfig);
    const at = { x: 0, y: 0, z: 0, size: 0.5, tilt: 0, appear: 'fade' } as const;
    const singles: ImageTrackingPart[] = [
      { type: 'character', media: 'image', file: 'image-2.png', lines: ['a'], ...at },
      { type: 'slides', files: ['image-2.png', 'image-3.png'], ...at },
      { type: 'narration', file: 'audio-1.mp3', ...at },
    ];
    for (const part of singles) expect(canDuplicatePart(withParts(part), 0)).toBe(false);
    expect(canDuplicatePart(withParts(label), 0)).toBe(true);
    expect(canDuplicatePart(withParts(label), 1)).toBe(false);
    const of = (count: number) => withParts(...Array.from({ length: count }, () => label));
    expect(canDuplicatePart(of(19), 0)).toBe(true);
    expect(canDuplicatePart(of(20), 0)).toBe(false);
  });

  it('リンクが合わせて 3 個を超えるなら複製できない', () => {
    const at = { x: 0, y: 0, z: 0, size: 0.5, tilt: 0, appear: 'fade' } as const;
    const colors = { color: '#FFFFFF', textColor: '#000000' };
    const url = { label: '見る', url: 'https://example.com/' };
    const link: ImageTrackingPart = { type: 'link', ...url, ...colors, ...at };
    const card = (count: number): ImageTrackingPart => ({
      type: 'card',
      heading: '見出し',
      text: '',
      links: Array.from({ length: count }, () => url),
      ...colors,
      ...at,
    });
    expect(canDuplicatePart(withParts(card(1), link), 0)).toBe(true);
    expect(canDuplicatePart(withParts(link, link), 0)).toBe(true);
    expect(canDuplicatePart(withParts(link, link, link), 0)).toBe(false);
    expect(canDuplicatePart(withParts(card(2)), 0)).toBe(false);
    expect(canDuplicatePart(withParts(card(0), link, link, link), 0)).toBe(true);
  });
});
