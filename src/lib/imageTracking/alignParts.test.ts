import { describe, expect, it } from 'vitest';
import { itConfig } from '../../../test/imageTrackingConfig';
import {
  alignPartFields,
  alignPartKeys,
  alignPartName,
  alignParts,
  isPartAligned,
  type PartAlignField,
} from './alignParts';
import {
  type ImageTrackingConfig,
  type ImageTrackingPart,
  parseImageTrackingConfig,
} from './config';

const at = { x: 0, y: 0, z: 0, size: 0.5, tilt: 90, appear: 'fade' } as const;
const image: ImageTrackingPart = { type: 'image', file: 'image-2.png', ...at };
const image2: ImageTrackingPart = {
  type: 'image',
  file: 'image-3.png',
  ...at,
  x: 0.4,
  z: 0.2,
  size: 0.8,
  tilt: 0,
  appear: 'pop',
};
const text: ImageTrackingPart = {
  type: 'text',
  text: '新発売',
  color: '#14213D',
  ...at,
  size: 0.6,
  tilt: 45,
};
const link: ImageTrackingPart = {
  type: 'link',
  label: '詳しく見る',
  url: 'https://example.com/a',
  color: '#2E6BE5',
  textColor: '#FFFFFF',
  ...at,
};
const shape: ImageTrackingPart = {
  type: 'shape',
  shape: 'box',
  color: '#FF0000',
  spin: true,
  ...at,
};
const voice: ImageTrackingPart = { type: 'narration', file: 'audio-1.mp3', ...at };
const fitted: ImageTrackingPart = {
  type: 'video',
  file: 'video-1.mp4',
  fitImage: true,
  loop: false,
  ...at,
};

const withParts = (...parts: ImageTrackingPart[]): ImageTrackingConfig => ({
  ...itConfig,
  parts,
  ui: { sound: 'none' },
});
const all = withParts(image, image2, text, link, shape, voice, fitted);
const ANY: PartAlignField[] = ['tilt', 'z', 'appear', 'delay', 'orbit', 'motion'];

/** field を index の部品からそろえ、変わった部品の番号と、変わった後の部品を返す */
function align(config: ImageTrackingConfig, index: number, field: PartAlignField) {
  const next = alignParts(config, index, field);
  expect(parseImageTrackingConfig(next).ok).toBe(true);
  const changed = next.parts.flatMap((part, i) =>
    JSON.stringify(part) === JSON.stringify(config.parts[i]) ? [] : [i],
  );
  return { parts: next.parts, changed };
}

describe('alignPartFields（R1・R3・R4）', () => {
  it('同じ種類がほかにある画像は「幅」と、種類を問わない 6 項目', () => {
    expect(alignPartFields(all, 0)).toEqual({ same: ['size'], any: ANY });
  });

  it('同じ種類がほかに無い部品は、種類を問わない項目だけ', () => {
    expect(alignPartFields(all, 2)).toEqual({ same: [], any: ANY });
  });

  it('3D の形は、形・色・自転・幅をそろえられ、いつも立つので傾きは出ない', () => {
    expect(alignPartFields(withParts(shape, shape, image), 0)).toEqual({
      same: ['shape', 'color', 'spin', 'size'],
      any: ['z', 'appear', 'delay', 'orbit', 'motion'],
    });
  });

  it('リンクのボタンは周りを回れない', () => {
    expect(alignPartFields(withParts(link, link, image), 0)).toEqual({
      same: ['color', 'size'],
      any: ['tilt', 'z', 'appear', 'delay', 'motion'],
    });
  });

  it('画像にぴったり重ねる動画とは、登場の仕方と待ち時間だけ。重ねない動画とは置き場所もそろえられる', () => {
    const placed = { ...fitted, fitImage: false } as ImageTrackingPart;
    for (const index of [0, 1]) {
      expect(alignPartFields(withParts(image, fitted), index)).toEqual({
        same: [],
        any: ['appear', 'delay'],
      });
      expect(alignPartFields(withParts(image, placed), index).any).toEqual([
        'tilt',
        'z',
        'appear',
        'delay',
      ]);
    }
  });

  it('1 つだけ・ナレーションが相手・ナレーションを選んだときは何も無い', () => {
    const none = { same: [], any: [] };
    expect(alignPartFields(withParts(image), 0)).toEqual(none);
    expect(alignPartFields(withParts(image, voice), 0)).toEqual(none);
    expect(alignPartFields(all, 5)).toEqual(none);
  });
});

describe('alignParts（R2・R3）', () => {
  it('幅は同じ種類の部品だけに入り、ほかの項目は変わらない', () => {
    const { parts, changed } = align(all, 0, 'size');
    expect(changed).toEqual([1]);
    expect(parts[1]).toEqual({ ...image2, size: 0.5 });
  });

  it('登場の仕方はナレーションのほかすべてに入る', () => {
    const { parts, changed } = align(all, 1, 'appear');
    expect(changed).toEqual([0, 2, 3, 4, 6]);
    expect(parts.map((p) => p.appear)).toEqual(['pop', 'pop', 'pop', 'pop', 'pop', 'fade', 'pop']);
  });

  it('傾きは 3D の形・ナレーション・重ねる動画に入らない', () => {
    const { parts, changed } = align(all, 1, 'tilt');
    expect(changed).toEqual([0, 2, 3]);
    expect(parts.map((p) => p.tilt)).toEqual([0, 0, 0, 0, 90, 90, 90]);
  });

  it('浮かせる高さは 3D の形にも入る', () => {
    const { parts, changed } = align(all, 1, 'z');
    expect(changed).toEqual([0, 2, 3, 4]);
    expect(parts[4]).toEqual({ ...shape, z: 0.2 });
  });

  it('待ち時間はナレーションに入らず、0 にそろえると項目ごと消える', () => {
    const late = (part: ImageTrackingPart) => ({ ...part, delay: 2 });
    expect(align(withParts(late(image), text, voice), 0, 'delay').parts).toEqual([
      late(image),
      late(text),
      voice,
    ]);
    const { parts } = align(withParts({ ...image, delay: 0 }, late(text)), 0, 'delay');
    expect(parts[1]).toEqual(text);
  });

  it('周りを回るはリンクのボタン・動画に入らない', () => {
    const orbiting = { ...image, orbit: 'slow' } as ImageTrackingPart;
    const { parts, changed } = align(withParts(orbiting, text, link, shape, fitted), 0, 'orbit');
    expect(changed).toEqual([1, 3]);
    expect(parts[1]).toEqual({ ...text, orbit: 'slow' });
    expect(align(withParts(image, orbiting), 0, 'orbit').parts[1]).toEqual(image);
  });

  it('出た後の動きは、持てる部品だけに入り、「動かない」なら項目ごと消える', () => {
    const bouncing = { ...image, motion: 'bounce' } as ImageTrackingPart;
    const pulsing = { ...text, motion: 'pulse' } as ImageTrackingPart;
    const config = withParts(bouncing, pulsing, link, shape, voice, fitted);
    const { parts, changed } = align(config, 0, 'motion');
    expect(changed).toEqual([1, 2, 3]);
    expect(parts[2]).toEqual({ ...link, motion: 'bounce' });
    const still = { ...image, motion: 'still' } as ImageTrackingPart;
    expect(align(withParts(still, pulsing), 0, 'motion').parts[1]).toEqual(text);
  });

  it('リンクのボタンの色は、地の色と文字の色を一緒にそろえる', () => {
    const other = {
      ...link,
      label: '買う',
      url: 'https://example.com/b',
      color: '#FFD166',
      textColor: '#14213D',
    } as ImageTrackingPart;
    const { parts } = align(withParts(link, other, text), 0, 'color');
    expect(parts).toEqual([link, { ...other, color: '#2E6BE5', textColor: '#FFFFFF' }, text]);
  });

  it('解説カードの色も 2 色とも入り、中身は変わらない', () => {
    const card = {
      type: 'card',
      heading: '見出し',
      text: '文',
      links: [],
      color: '#FFFFFF',
      textColor: '#14213D',
      ...at,
    } as ImageTrackingPart;
    const other = {
      ...card,
      heading: '別',
      text: '別の文',
      file: 'image-2.png',
      links: [{ label: '見る', url: 'https://example.com/a' }],
      color: '#000000',
      textColor: '#FFD166',
    } as ImageTrackingPart;
    expect(align(withParts(card, other), 0, 'color').parts).toEqual([
      card,
      { ...other, color: '#FFFFFF', textColor: '#14213D' },
    ]);
  });

  it('解説カード・キャラクター・ページ送りには、姿勢と登場だけが入る', () => {
    const others = [
      {
        type: 'card',
        heading: '見出し',
        text: '',
        links: [],
        color: '#FFFFFF',
        textColor: '#14213D',
        ...at,
      },
      { type: 'character', media: 'image', file: 'image-2.png', lines: ['こんにちは'], ...at },
      { type: 'slides', files: ['image-2.png', 'image-3.png'], ...at },
    ] as ImageTrackingPart[];
    const model = { ...image2, delay: 2, motion: 'bounce', orbit: 'fast' } as ImageTrackingPart;
    const config = withParts(model, ...others);
    expect(alignPartFields(config, 0)).toEqual({ same: [], any: ['tilt', 'z', 'appear', 'delay'] });
    const next = (['tilt', 'z', 'appear', 'delay', 'orbit', 'motion'] as const).reduce(
      (now, field) => alignParts(now, 0, field),
      config,
    );
    expect(next.parts.slice(1)).toEqual(
      others.map((part) => ({ ...part, tilt: 0, z: 0.2, appear: 'pop', delay: 2 })),
    );
  });

  it('3D の形の形・色・自転も、項目ごとに入る。文字の色は変わらない', () => {
    const ball = {
      ...shape,
      shape: 'sphere',
      color: '#00FF00',
      spin: false,
    } as ImageTrackingPart;
    const config = withParts(shape, ball, text);
    expect(align(config, 0, 'shape').parts).toEqual([shape, { ...ball, shape: 'box' }, text]);
    expect(align(config, 0, 'color').parts).toEqual([shape, { ...ball, color: '#FF0000' }, text]);
    expect(align(config, 0, 'spin').parts).toEqual([shape, { ...ball, spin: true }, text]);
  });

  it('相手の誤った値も、手本の値になる（R7）', () => {
    const broken = withParts(image, { ...image2, size: 5 } as ImageTrackingPart);
    expect(align(broken, 0, 'size').parts[1]?.size).toBe(0.5);
  });
});

describe('isPartAligned（R6）', () => {
  it('書いていないのと同じ意味の値・色の大文字小文字は同じとみなし、押しても同じ設定を返す', () => {
    const same = withParts(shape, {
      ...shape,
      color: '#ff0000',
      delay: 0,
      motion: 'still',
      x: 1,
    } as ImageTrackingPart);
    for (const field of ['color', 'delay', 'motion', 'orbit', 'size'] as const) {
      expect(isPartAligned(same, 0, field)).toBe(true);
      expect(alignParts(same, 0, field)).toBe(same);
    }
  });

  it('入れる先が 1 つでも違えばそろっていない。入らない部品との違いは見ない', () => {
    expect(isPartAligned(all, 0, 'size')).toBe(false);
    expect(isPartAligned(withParts(image, text, shape), 0, 'size')).toBe(true);
    const lying = { ...shape, tilt: 10 } as ImageTrackingPart;
    expect(isPartAligned(withParts(image, link, lying), 0, 'tilt')).toBe(true);
  });
});

it('ボタンの名前と、誤りを探す場所', () => {
  expect(alignPartName('size')).toBe('幅');
  expect(alignPartName('motion')).toBe('出た後の動き');
  expect(alignPartKeys('color')).toEqual(['color', 'textColor']);
  expect(alignPartKeys('delay')).toEqual(['delay']);
});
