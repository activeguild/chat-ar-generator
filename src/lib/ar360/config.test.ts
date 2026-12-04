import { describe, expect, it } from 'vitest';
import { type Ar360Config, OBJECT_SHAPES, parseAr360Config } from './config';

const valid: Ar360Config = {
  title: '夜の森で探そう',
  description: '周りに隠れた光を見つけよう',
  background: {
    type: 'procedural',
    sky: { top: '#0F1B3D', middle: '#3B5B94', horizon: '#F2B279' },
    stars: 400,
    celestial: 'moon',
    celestialAzimuth: 120,
    mountains: { far: '#4A4F7E', near: '#262D52' },
    ground: '#1F2A4A',
    gridLine: '#2EC4B6',
  },
  objects: [{ shape: 'torusKnot', color: '#F2A541', label: '正面' }],
  radius: 5,
  features: { findGame: true, spatialAudio: true, fireworks: false, walking: true },
};

const withObjects = (n: number) =>
  Array.from({ length: n }, () => ({ shape: 'box', color: '#FFFFFF', label: '' }));

describe('parseAr360Config', () => {
  it('範囲内の設定はそのまま通す', () => {
    expect(parseAr360Config(valid)).toEqual({ ok: true, config: valid });
  });

  it('アップロードした画像の背景を受け付ける', () => {
    const config = { ...valid, background: { type: 'image', file: 'pano.jpg' } };
    expect(parseAr360Config(config)).toEqual({ ok: true, config });
  });

  it('形は 9 種類', () => {
    expect(OBJECT_SHAPES).toEqual([
      'torusKnot',
      'icosahedron',
      'octahedron',
      'torus',
      'dodecahedron',
      'cone',
      'box',
      'sphere',
      'tetrahedron',
    ]);
  });

  it.each([
    [1, true],
    [12, true],
    [0, false],
    [13, false],
  ])('オブジェクト %i 個の受け付けは %s', (n, ok) => {
    expect(parseAr360Config({ ...valid, objects: withObjects(n) }).ok).toBe(ok);
  });

  it.each([
    ['タイトル 1 文字', { title: 'a' }, true],
    ['タイトル 40 文字', { title: 'あ'.repeat(40) }, true],
    ['タイトル 0 文字', { title: '' }, false],
    ['タイトル 41 文字', { title: 'あ'.repeat(41) }, false],
    ['説明文 0 文字', { description: '' }, true],
    ['説明文 200 文字', { description: 'あ'.repeat(200) }, true],
    ['説明文 201 文字', { description: 'あ'.repeat(201) }, false],
    ['半径 2', { radius: 2 }, true],
    ['半径 10', { radius: 10 }, true],
    ['半径 1.9', { radius: 1.9 }, false],
    ['半径 10.1', { radius: 10.1 }, false],
  ])('%s', (_name, patch, ok) => {
    expect(parseAr360Config({ ...valid, ...patch }).ok).toBe(ok);
  });

  it.each([
    ['ラベル 12 文字', { label: 'あ'.repeat(12) }, true],
    ['ラベル 13 文字', { label: 'あ'.repeat(13) }, false],
    ['未知の形', { shape: 'star' }, false],
    ['色が #RGB', { color: '#FFF' }, false],
    ['色が名前', { color: 'red' }, false],
    ['色が小文字の 16 進', { color: '#a1b2c3' }, true],
  ])('オブジェクトの%s', (_name, patch, ok) => {
    const objects = [{ ...valid.objects[0], ...patch }];
    expect(parseAr360Config({ ...valid, objects }).ok).toBe(ok);
  });

  it.each([
    ['星 0', { stars: 0 }, true],
    ['星 800', { stars: 800 }, true],
    ['星 801', { stars: 801 }, false],
    ['星 -1', { stars: -1 }, false],
    ['星が小数', { stars: 1.5 }, false],
    ['方角 0', { celestialAzimuth: 0 }, true],
    ['方角 359', { celestialAzimuth: 359 }, true],
    ['方角 360', { celestialAzimuth: 360 }, false],
    ['方角 -1', { celestialAzimuth: -1 }, false],
    ['太陽', { celestial: 'sun' }, true],
    ['なし', { celestial: 'none' }, true],
    ['未知の天体', { celestial: 'planet' }, false],
    ['地面の色が不正', { ground: 'blue' }, false],
  ])('背景の%s', (_name, patch, ok) => {
    const background = { ...valid.background, ...patch };
    expect(parseAr360Config({ ...valid, background }).ok).toBe(ok);
  });

  it('画像の背景のファイル名はアップロードした画像の名前だけ', () => {
    const bg = (file: string) => ({ ...valid, background: { type: 'image', file } });
    for (const file of ['pano.png', 'pano.jpg', 'pano-1.jpg', 'pano-12.png']) {
      expect(parseAr360Config(bg(file)).ok).toBe(true);
    }
    for (const file of ['pano-0.jpg', 'pano-1x.jpg', 'pano-1.jpg.exe', 'xpano.jpg', 'pano.gif']) {
      expect(parseAr360Config(bg(file)).ok).toBe(false);
    }
    expect(parseAr360Config(bg('../secret.jpg')).ok).toBe(false);
    expect(parseAr360Config(bg('https://example.com/a.jpg')).ok).toBe(false);
  });

  it('知らない項目があると受け付けない', () => {
    expect(parseAr360Config({ ...valid, extra: 1 }).ok).toBe(false);
    expect(parseAr360Config({ ...valid, features: { ...valid.features, ghost: true } }).ok).toBe(
      false,
    );
  });

  it('不足があると、どこが悪いかを文で返す', () => {
    const { features: _omit, ...rest } = valid;
    const result = parseAr360Config({ ...rest, objects: withObjects(20) });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toContain('objects: 12 個以下にしてください');
    expect(result.errors).toContain('features: 必須です');
  });

  it('数値の範囲外は境界と向きを文で返す', () => {
    const errors = (patch: object) => {
      const result = parseAr360Config({ ...valid, ...patch });
      return result.ok ? [] : result.errors;
    };
    expect(errors({ radius: 20 })).toEqual(['radius: 10 以下にしてください']);
    expect(errors({ radius: 1 })).toEqual(['radius: 2 以上にしてください']);
    const bg = (patch: object) => ({ background: { ...valid.background, ...patch } });
    expect(errors(bg({ celestialAzimuth: 360 }))).toEqual([
      'background.celestialAzimuth: 360 未満にしてください',
    ]);
    expect(errors(bg({ stars: -1 }))).toEqual(['background.stars: 0 以上にしてください']);
  });

  it('数・文字数・型・色の誤りをそれぞれの文で返す', () => {
    const errors = (patch: object) => {
      const result = parseAr360Config({ ...valid, ...patch });
      return result.ok ? [] : result.errors;
    };
    expect(errors({ objects: [] })).toEqual(['objects: 1 個以上にしてください']);
    expect(errors({ title: '' })).toEqual(['title: 1 文字以上にしてください']);
    expect(errors({ title: 'あ'.repeat(41) })).toEqual(['title: 40 文字以下にしてください']);
    expect(errors({ title: 1 })).toEqual(['title: string にしてください']);
    const sky = (top: string) => ({
      background: {
        ...valid.background,
        sky: { ...(valid.background as { sky: object }).sky, top },
      },
    });
    expect(errors(sky('red'))).toEqual(['background.sky.top: #RRGGBB の形にしてください']);
    expect(errors(sky('x#FFFFFF'))).toHaveLength(1);
    expect(errors(sky('#FFFFFFx'))).toHaveLength(1);
    expect(errors(sky('#fFa012'))).toEqual([]);
  });

  it('オブジェクトでない値は受け付けない', () => {
    const result = parseAr360Config('x');
    expect(result).toEqual({ ok: false, errors: ['(全体): オブジェクトにしてください'] });
  });
});
