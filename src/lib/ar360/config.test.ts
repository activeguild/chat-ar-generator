import { describe, expect, it } from 'vitest';
import {
  type Ar360Config,
  OBJECT_SHAPES,
  parseAr360Config,
  StoredAr360ConfigSchema,
  upgradeLegacyConfig,
} from './config';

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
  layout: { type: 'ring', distance: 5 },
  lp: {
    layout: 'center',
    background: { type: 'solid', color: '#FBF7EF' },
    textColor: '#14213D',
    buttonColor: '#F2A541',
    buttonTextColor: '#14213D',
    heading: 'LP の見出し',
    body: 'LP の本文',
    button: '始める',
    showHowTo: true,
  },
  ui: {
    compass: 'top',
    viewToggle: 'bottom',
    sound: 'bottom',
    recenter: 'bottom',
    counter: 'top',
    reticle: true,
  },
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
    ['距離 1', { layout: { type: 'ring', distance: 1 } }, true],
    ['距離 20', { layout: { type: 'ring', distance: 20 } }, true],
    ['距離 0.9', { layout: { type: 'ring', distance: 0.9 } }, false],
    ['距離 20.1', { layout: { type: 'ring', distance: 20.1 } }, false],
    ['弧の幅 30', { layout: { type: 'arc', distance: 5, width: 30 } }, true],
    ['弧の幅 330', { layout: { type: 'arc', distance: 5, width: 330 } }, true],
    ['弧の幅 29', { layout: { type: 'arc', distance: 5, width: 29 } }, false],
    ['弧の幅 400', { layout: { type: 'arc', distance: 5, width: 400 } }, false],
    ['弧の幅なし', { layout: { type: 'arc', distance: 5 } }, false],
    ['正面に集める', { layout: { type: 'front', distance: 5 } }, true],
    ['種 0', { layout: { type: 'scatter', distance: 5, seed: 0 } }, true],
    ['種 999999', { layout: { type: 'scatter', distance: 5, seed: 999999 } }, true],
    ['種 1000000', { layout: { type: 'scatter', distance: 5, seed: 1000000 } }, false],
    ['種 -1', { layout: { type: 'scatter', distance: 5, seed: -1 } }, false],
    ['種 1.5', { layout: { type: 'scatter', distance: 5, seed: 1.5 } }, false],
    ['知らない配置の型', { layout: { type: 'grid', distance: 5 } }, false],
    ['以前の radius', { radius: 5 }, false],
    ['LP の型 bottom', { lp: { ...valid.lp, layout: 'bottom' } }, true],
    ['LP の型 left', { lp: { ...valid.lp, layout: 'left' } }, true],
    ['LP の型 right', { lp: { ...valid.lp, layout: 'right' } }, false],
    [
      'LP のグラデーション',
      { lp: { ...valid.lp, background: { type: 'gradient', from: '#102040', to: '#406080' } } },
      true,
    ],
    [
      'LP のグラデーションの色が 1 つ',
      { lp: { ...valid.lp, background: { type: 'gradient', from: '#102040' } } },
      false,
    ],
    ['LP の背景をぼかす', { lp: { ...valid.lp, background: { type: 'blurredPanorama' } } }, true],
    ['LP の文字色が red', { lp: { ...valid.lp, textColor: 'red' } }, false],
    ['LP の見出し 40 文字', { lp: { ...valid.lp, heading: 'あ'.repeat(40) } }, true],
    ['LP の見出し 41 文字', { lp: { ...valid.lp, heading: 'あ'.repeat(41) } }, false],
    ['LP の見出し 0 文字', { lp: { ...valid.lp, heading: '' } }, false],
    ['LP の本文 200 文字', { lp: { ...valid.lp, body: 'あ'.repeat(200) } }, true],
    ['LP の本文 201 文字', { lp: { ...valid.lp, body: 'あ'.repeat(201) } }, false],
    ['ボタン 20 文字', { lp: { ...valid.lp, button: 'あ'.repeat(20) } }, true],
    ['ボタン 21 文字', { lp: { ...valid.lp, button: 'あ'.repeat(21) } }, false],
    ['ボタン 0 文字', { lp: { ...valid.lp, button: '' } }, false],
    [
      'UI をすべて出さない',
      {
        ui: {
          compass: 'none',
          viewToggle: 'none',
          sound: 'none',
          recenter: 'none',
          counter: 'none',
          reticle: false,
        },
      },
      true,
    ],
    ['目盛りを左', { ui: { ...valid.ui, compass: 'left' } }, false],
  ])('%s', (_name, patch, ok) => {
    expect(parseAr360Config({ ...valid, ...patch }).ok).toBe(ok);
  });

  it.each([
    ['ラベル 12 文字', { label: 'あ'.repeat(12) }, true],
    ['大きさ 0.2', { scale: 0.2 }, true],
    ['大きさ 3', { scale: 3 }, true],
    ['大きさ 0.1', { scale: 0.1 }, false],
    ['大きさ 5', { scale: 5 }, false],
    ['高さ -2', { height: -2 }, true],
    ['高さ 5', { height: 5 }, true],
    ['高さ -2.1', { height: -2.1 }, false],
    ['高さ 5.1', { height: 5.1 }, false],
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
    expect(errors({ layout: { type: 'ring', distance: 25 } })).toEqual([
      'layout.distance: 20 以下にしてください',
    ]);
    expect(errors({ layout: { type: 'ring', distance: 0 } })).toEqual([
      'layout.distance: 1 以上にしてください',
    ]);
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

  it('個別に指定のときは各オブジェクトの方角と距離が必須', () => {
    const layout = { type: 'manual' };
    const objects = [
      { shape: 'box', color: '#FFFFFF', label: '', azimuth: 90, distance: 3, height: 2 },
      { shape: 'box', color: '#FFFFFF', label: '' },
      { shape: 'box', color: '#FFFFFF', label: '', azimuth: 0 },
      { shape: 'box', color: '#FFFFFF', label: '', distance: 4 },
    ];
    expect(parseAr360Config({ ...valid, layout, objects })).toEqual({
      ok: false,
      errors: [
        'objects.1.azimuth: 配置が manual のときは必須です',
        'objects.1.distance: 配置が manual のときは必須です',
        'objects.2.distance: 配置が manual のときは必須です',
        'objects.3.azimuth: 配置が manual のときは必須です',
      ],
    });
    expect(parseAr360Config({ ...valid, layout, objects: [objects[0]] }).ok).toBe(true);
  });

  it('個別に指定でない配置では、方角と距離を書けない（高さ・大きさは書ける）', () => {
    const errors = (patch: object) => {
      const r = parseAr360Config({ ...valid, objects: [{ ...valid.objects[0], ...patch }] });
      return r.ok ? [] : r.errors;
    };
    const message = 'objects.0: 方角と距離は配置が manual のときだけ書けます';
    expect(errors({ azimuth: 90 })).toEqual([message]);
    expect(errors({ distance: 3 })).toEqual([message]);
    expect(errors({ azimuth: 0, distance: 3 })).toEqual([message]);
    expect(errors({ height: 1.5, scale: 2 })).toEqual([]);
  });

  it('個別の方角・距離の範囲', () => {
    const ok = (azimuth: number, distance: number) =>
      parseAr360Config({
        ...valid,
        layout: { type: 'manual' },
        objects: [{ ...valid.objects[0], azimuth, distance }],
      }).ok;
    expect(ok(0, 1)).toBe(true);
    expect(ok(359.9, 20)).toBe(true);
    expect(ok(360, 5)).toBe(false);
    expect(ok(-1, 5)).toBe(false);
    expect(ok(90, 0.9)).toBe(false);
    expect(ok(90, 25)).toBe(false);
  });

  it('音のボタンは立体音響か花火が ON のときだけ', () => {
    const check = (spatialAudio: boolean, fireworks: boolean, sound: string) =>
      parseAr360Config({
        ...valid,
        features: { ...valid.features, spatialAudio, fireworks },
        ui: { ...valid.ui, sound },
      });
    expect(check(false, false, 'top')).toEqual({
      ok: false,
      errors: ['ui.sound: 音のボタンは立体音響か花火を ON にしたときだけ出せます'],
    });
    expect(check(false, false, 'bottom').ok).toBe(false);
    expect(check(false, false, 'none').ok).toBe(true);
    expect(check(true, false, 'top').ok).toBe(true);
    expect(check(false, true, 'bottom').ok).toBe(true);
  });

  it('見つけた数・照準は見つけるゲームが ON のときだけ', () => {
    const check = (findGame: boolean, counter: string, reticle: boolean) =>
      parseAr360Config({
        ...valid,
        features: { ...valid.features, findGame },
        ui: { ...valid.ui, counter, reticle },
      });
    const message = 'ui: 見つけた数・照準は見つけるゲームを ON にしたときだけ出せます';
    expect(check(false, 'bottom', false)).toEqual({ ok: false, errors: [message] });
    expect(check(false, 'none', true)).toEqual({ ok: false, errors: [message] });
    expect(check(false, 'none', false).ok).toBe(true);
    expect(check(true, 'bottom', true).ok).toBe(true);
  });

  it('形の誤りがあるときは、項目をまたいだ検査より先にそれを返す', () => {
    const r = parseAr360Config({
      ...valid,
      title: '',
      features: { ...valid.features, findGame: false },
    });
    expect(r).toEqual({ ok: false, errors: ['title: 1 文字以上にしてください'] });
  });
});

describe('以前の形の設定', () => {
  const legacy = {
    title: '夜の森',
    description: '光を探そう',
    background: valid.background,
    objects: [{ shape: 'box' as const, color: '#FFFFFF', label: 'a' }],
    radius: 7,
    features: { findGame: true, spatialAudio: false, fireworks: true, walking: false },
  };

  it('ぐるり一周・元の半径、中央の LP、今までと同じ UI の位置に読み替える', () => {
    expect(StoredAr360ConfigSchema.parse(legacy)).toEqual({
      title: '夜の森',
      description: '光を探そう',
      background: valid.background,
      objects: [{ shape: 'box', color: '#FFFFFF', label: 'a' }],
      features: legacy.features,
      layout: { type: 'ring', distance: 7 },
      lp: {
        layout: 'center',
        background: { type: 'solid', color: '#FBF7EF' },
        textColor: '#14213D',
        buttonColor: '#F2A541',
        buttonTextColor: '#14213D',
        heading: '夜の森',
        body: '光を探そう',
        button: 'カメラとセンサーを使って始める',
        showHowTo: true,
      },
      ui: {
        compass: 'top',
        viewToggle: 'bottom',
        sound: 'bottom',
        recenter: 'bottom',
        counter: 'top',
        reticle: true,
      },
    });
  });

  it('読み替えた設定は今の検証も通る', () => {
    for (const features of [
      { findGame: false, spatialAudio: false, fireworks: false, walking: false },
      { findGame: true, spatialAudio: true, fireworks: false, walking: true },
    ]) {
      const upgraded = upgradeLegacyConfig({ ...legacy, features });
      expect(parseAr360Config(upgraded)).toEqual({ ok: true, config: upgraded });
    }
    const quiet = upgradeLegacyConfig({
      ...legacy,
      features: { findGame: false, spatialAudio: false, fireworks: false, walking: false },
    });
    expect(quiet.ui).toMatchObject({ sound: 'none', counter: 'none', reticle: false });
    const loud = upgradeLegacyConfig({
      ...legacy,
      features: { findGame: false, spatialAudio: true, fireworks: false, walking: false },
    });
    expect(loud.ui.sound).toBe('bottom');
  });

  it('オブジェクトが複数ある以前の設定も読む（1〜12 個）', () => {
    const many = (n: number) =>
      StoredAr360ConfigSchema.safeParse({
        ...legacy,
        objects: Array.from({ length: n }, () => legacy.objects[0]),
      }).success;
    expect(many(1)).toBe(true);
    expect(many(12)).toBe(true);
    expect(many(0)).toBe(false);
    expect(many(13)).toBe(false);
  });

  it('今の形の設定はそのまま読む', () => {
    expect(StoredAr360ConfigSchema.parse(valid)).toEqual(valid);
  });

  it('どちらの形でもない設定は読まない', () => {
    expect(StoredAr360ConfigSchema.safeParse({ ...legacy, radius: 1 }).success).toBe(false);
    expect(StoredAr360ConfigSchema.safeParse({ ...legacy, layout: valid.layout }).success).toBe(
      false,
    );
    expect(
      StoredAr360ConfigSchema.safeParse({
        ...legacy,
        objects: [{ shape: 'box', color: '#FFFFFF', label: 'a', scale: 2 }],
      }).success,
    ).toBe(false);
  });
});
