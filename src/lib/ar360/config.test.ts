import { describe, expect, it } from 'vitest';
import { ZodIssueCode, type ZodParsedType } from 'zod';
import { type Ar360Config, configErrorMap, OBJECT_SHAPES, parseAr360Config } from './config';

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
    align: 'center',
    verticalPosition: 'center',
    background: { type: 'solid', color: '#FBF7EF' },
    textColor: '#14213D',
    buttonColor: '#F2A541',
    buttonTextColor: '#14213D',
    font: 'gothic',
    buttonRadius: 'rounded',
    blocks: [
      { type: 'heading', text: 'LP の見出し', size: 'large' },
      { type: 'text', text: 'LP の本文' },
      { type: 'howTo' },
      { type: 'button', text: '始める' },
    ],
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
    const config = { ...valid, background: { type: 'image', file: 'image-1.jpg' } };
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
    ['知らない項目 radius', { radius: 5 }, false],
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
    ['向き ±180', { rotation: { x: -180, y: 180, z: 0 } }, true],
    ['向き 180.1', { rotation: { x: 0, y: 180.1, z: 0 } }, false],
    ['向き -180.1', { rotation: { x: 0, y: 0, z: -180.1 } }, false],
    ['向き x が無い', { rotation: { y: 0, z: 0 } }, false],
    ['向きに余計な項目', { rotation: { x: 0, y: 0, z: 0, w: 0 } }, false],
    ['自転しない', { spin: false }, true],
    ['自転が文字', { spin: 'no' }, false],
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
    for (const file of ['image-1.jpg', 'image-12.png']) {
      expect(parseAr360Config(bg(file)).ok).toBe(true);
    }
    for (const file of [
      'image.jpg',
      'image.png',
      'image-0.jpg',
      'image-1x.jpg',
      'image-1.jpg.exe',
      'ximage-1.jpg',
      'image-1.gif',
      'pano-1.jpg',
    ]) {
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
    expect(errors({ title: 1 })).toEqual(['title: 文字列にしてください']);
    expect(errors({ background: { ...valid.background, stars: 1.5 } })).toEqual([
      'background.stars: 整数にしてください',
    ]);
    expect(errors({ features: { ...valid.features, walking: 'yes' } })).toEqual([
      'features.walking: true か false にしてください',
    ]);
    expect(errors({ objects: 'x' })).toEqual(['objects: 配列にしてください']);
    // 編集画面で数の欄を空にしたとき（NaN）も、数を求めていると分かる文にする
    expect(errors({ layout: { type: 'ring', distance: Number.NaN } })).toEqual([
      'layout.distance: 数にしてください',
    ]);
    expect(errors({ layout: { type: 'ring', distance: '5' } })).toEqual([
      'layout.distance: 数にしてください',
    ]);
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

  it('選択肢の誤りは、選べる値を全部並べて返す', () => {
    const errors = (patch: object) => {
      const result = parseAr360Config({ ...valid, ...patch });
      return result.ok ? [] : result.errors;
    };
    expect(errors({ objects: [{ shape: 'pyramid', color: '#FFFFFF', label: '' }] })).toEqual([
      'objects.0.shape: torusKnot / icosahedron / octahedron / torus / dodecahedron / cone / box / sphere / tetrahedron のどれかにしてください',
    ]);
    expect(errors({ background: { ...valid.background, celestial: 'star' } })).toEqual([
      'background.celestial: sun / moon / none のどれかにしてください',
    ]);
  });

  it('選択肢の項目に文字列でない値が来ても、選べる値を全部並べて返す（抜けたときは必須）', () => {
    const errors = (patch: object) => {
      const result = parseAr360Config({ ...valid, ...patch });
      return result.ok ? [] : result.errors;
    };
    const shapes =
      'objects.0.shape: torusKnot / icosahedron / octahedron / torus / dodecahedron / cone / box / sphere / tetrahedron のどれかにしてください';
    expect(errors({ objects: [{ shape: 5, color: '#FFFFFF', label: '' }] })).toEqual([shapes]);
    expect(errors({ objects: [{ shape: null, color: '#FFFFFF', label: '' }] })).toEqual([shapes]);
    expect(errors({ background: { ...valid.background, celestial: true } })).toEqual([
      'background.celestial: sun / moon / none のどれかにしてください',
    ]);
    expect(errors({ ui: { ...valid.ui, compass: 1 } })).toEqual([
      'ui.compass: none / top / bottom のどれかにしてください',
    ]);
    expect(errors({ objects: [{ color: '#FFFFFF', label: '' }] })).toEqual([
      'objects.0.shape: 必須です',
    ]);
  });

  it('type の誤り・抜けは、選べる type を全部並べて返す', () => {
    const errors = (patch: object) => {
      const result = parseAr360Config({ ...valid, ...patch });
      return result.ok ? [] : result.errors;
    };
    const message = 'layout.type: ring / arc / front / scatter / manual のどれかにしてください';
    expect(errors({ layout: { type: 'spiral', distance: 5 } })).toEqual([message]);
    expect(errors({ layout: { distance: 5 } })).toEqual([message]);
    expect(errors({ background: { type: 'video' } })).toEqual([
      'background.type: procedural / image のどれかにしてください',
    ]);
    expect(errors({ layout: { type: 5, distance: 5 } })).toEqual([message]);
    expect(errors({ layout: { type: null, distance: 5 } })).toEqual([message]);
    expect(errors({ lp: { ...valid.lp, background: { color: '#FFFFFF' } } })).toEqual([
      'lp.background.type: solid / gradient / blurredPanorama / image のどれかにしてください',
    ]);
    expect(errors({ lp: { ...valid.lp, blocks: [{ type: 'video' }] } })).toEqual([
      'lp.blocks.0.type: image / logo / heading / text / list / button / howTo / spacer のどれかにしてください',
    ]);
  });

  it('使えない項目は、項目の名前を並べて返す', () => {
    const errors = (patch: object) => {
      const result = parseAr360Config({ ...valid, ...patch });
      return result.ok ? [] : result.errors;
    };
    expect(
      errors({ objects: [{ shape: 'box', color: '#FFFFFF', label: '', foo: 1, bar: 2 }] }),
    ).toEqual(['objects.0: 使えない項目があります: foo, bar']);
    expect(errors({ layout: { type: 'ring', distance: 5, foo: 1 } })).toEqual([
      'layout: 使えない項目があります: foo',
    ]);
    expect(errors({ extra: 1 })).toEqual(['(全体): 使えない項目があります: extra']);
  });

  it('この設定の形では起きない誤りは、zod の既定の文・型の名前のまま返す', () => {
    const ctx = { defaultError: 'Invalid date', data: undefined };
    expect(configErrorMap({ code: ZodIssueCode.invalid_date, path: [] }, ctx)).toEqual({
      message: 'Invalid date',
    });
    expect(
      configErrorMap(
        { code: ZodIssueCode.invalid_type, expected: 'bigint', received: 'string', path: [] },
        ctx,
      ),
    ).toEqual({ message: 'bigint にしてください' });
    // 選択肢の並び（'a' | 'b'）は expected の全体がその形のときだけ。前後に別の文字があれば型の名前として返す
    const typeError = (expected: string) =>
      configErrorMap(
        {
          code: ZodIssueCode.invalid_type,
          expected: expected as ZodParsedType,
          received: 'number',
          path: [],
        },
        ctx,
      );
    expect(typeError("'a' | 'b'")).toEqual({ message: 'a / b のどれかにしてください' });
    expect(typeError("x 'a'")).toEqual({ message: "x 'a' にしてください" });
    expect(typeError("'a' x")).toEqual({ message: "'a' x にしてください" });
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

  describe('LP', () => {
    const lp = (patch: object) => ({ ...valid, lp: { ...valid.lp, ...patch } });
    const blocks = (...extra: object[]) =>
      lp({ blocks: [...extra, { type: 'button', text: '始める' }] });
    const errors = (config: object) => {
      const r = parseAr360Config(config);
      return r.ok ? [] : r.errors;
    };

    it.each([
      ['左揃え', { align: 'left' }, true],
      ['右揃え', { align: 'right' }, false],
      ['縦の位置 上', { verticalPosition: 'top' }, true],
      ['縦の位置 下', { verticalPosition: 'bottom' }, true],
      ['縦の位置 左', { verticalPosition: 'left' }, false],
      ['明朝', { font: 'mincho' }, true],
      ['丸ゴシック', { font: 'rounded' }, true],
      ['知らない書体', { font: 'serif' }, false],
      ['ボタンの角 四角', { buttonRadius: 'square' }, true],
      ['ボタンの角 丸', { buttonRadius: 'pill' }, true],
      ['ボタンの角 不明', { buttonRadius: 'round' }, false],
      [
        'グラデーション',
        { background: { type: 'gradient', from: '#102040', to: '#406080' } },
        true,
      ],
      ['グラデーションの色が 1 つ', { background: { type: 'gradient', from: '#102040' } }, false],
      ['360 度背景をぼかす', { background: { type: 'blurredPanorama' } }, true],
      ['画像 暗さ 0', { background: { type: 'image', file: 'image-1.png', dim: 0 } }, true],
      ['画像 暗さ 0.8', { background: { type: 'image', file: 'image-1.png', dim: 0.8 } }, true],
      ['画像 暗さ 0.81', { background: { type: 'image', file: 'image-1.png', dim: 0.81 } }, false],
      ['画像 暗さ -0.1', { background: { type: 'image', file: 'image-1.png', dim: -0.1 } }, false],
      ['画像 暗さなし', { background: { type: 'image', file: 'image-1.png' } }, false],
      [
        '画像 名前が URL',
        { background: { type: 'image', file: 'https://x/a.png', dim: 0 } },
        false,
      ],
      ['文字色が red', { textColor: 'red' }, false],
      ['知らない項目', { heading: '見出し' }, false],
    ])('%s', (_name, patch, ok) => {
      expect(parseAr360Config(lp(patch)).ok).toBe(ok);
    });

    it.each([
      ['見出し 1 文字', { type: 'heading', text: 'a', size: 'medium' }, true],
      ['見出し 40 文字', { type: 'heading', text: 'あ'.repeat(40), size: 'small' }, true],
      ['見出し 41 文字', { type: 'heading', text: 'あ'.repeat(41), size: 'large' }, false],
      ['見出し 0 文字', { type: 'heading', text: '', size: 'large' }, false],
      ['見出しの大きさ不明', { type: 'heading', text: 'a', size: 'huge' }, false],
      ['文 300 文字', { type: 'text', text: 'あ'.repeat(300) }, true],
      ['文 301 文字', { type: 'text', text: 'あ'.repeat(301) }, false],
      ['文 0 文字', { type: 'text', text: '' }, false],
      ['箇条書き 1 行', { type: 'list', items: ['a'] }, true],
      ['箇条書き 6 行', { type: 'list', items: Array(6).fill('あ'.repeat(60)) }, true],
      ['箇条書き 7 行', { type: 'list', items: Array(7).fill('a') }, false],
      ['箇条書き 0 行', { type: 'list', items: [] }, false],
      ['箇条書き 61 文字', { type: 'list', items: ['あ'.repeat(61)] }, false],
      ['箇条書き 空の行', { type: 'list', items: [''] }, false],
      ['操作説明', { type: 'howTo' }, true],
      ['余白 小', { type: 'spacer', size: 'small' }, true],
      ['余白 大', { type: 'spacer', size: 'large' }, true],
      ['余白 不明', { type: 'spacer', size: 'xl' }, false],
      [
        '画像',
        { type: 'image', file: 'image-2.jpg', width: 'full', rounded: true, alt: 'あ'.repeat(60) },
        true,
      ],
      [
        '画像 幅 中',
        { type: 'image', file: 'image-2.jpg', width: 'medium', rounded: false, alt: '' },
        true,
      ],
      [
        '画像 幅 小',
        { type: 'image', file: 'image-2.jpg', width: 'small', rounded: false, alt: '' },
        true,
      ],
      [
        '画像 幅 不明',
        { type: 'image', file: 'image-2.jpg', width: 'half', rounded: false, alt: '' },
        false,
      ],
      [
        '画像 代わりの文 61 文字',
        { type: 'image', file: 'image-2.jpg', width: 'full', rounded: true, alt: 'あ'.repeat(61) },
        false,
      ],
      [
        '画像 名前が不正',
        { type: 'image', file: 'a.jpg', width: 'full', rounded: true, alt: '' },
        false,
      ],
      ['ロゴ', { type: 'logo', file: 'image-3.png', alt: 'ロゴ' }, true],
      ['ロゴ 名前が不正', { type: 'logo', file: '../a.png', alt: '' }, false],
      ['知らない部品', { type: 'video', file: 'image-1.png' }, false],
      ['部品の知らない項目', { type: 'howTo', text: 'x' }, false],
    ])('部品: %s', (_name, block, ok) => {
      expect(parseAr360Config(blocks(block)).ok).toBe(ok);
    });

    it('部品は 1〜12 個', () => {
      const n = (count: number) => blocks(...Array(count - 1).fill({ type: 'howTo' }));
      expect(parseAr360Config(n(1)).ok).toBe(true);
      expect(parseAr360Config(n(12)).ok).toBe(true);
      expect(errors(n(13))).toEqual(['lp.blocks: 12 個以下にしてください']);
      expect(errors(lp({ blocks: [] }))).toEqual(['lp.blocks: 1 個以上にしてください']);
    });

    it('画像の名前が違うときは、アップロードした画像の名前にするよう返す', () => {
      expect(errors(lp({ background: { type: 'image', file: 'a.jpg', dim: 0 } }))).toEqual([
        'lp.background.file: アップロードした画像の名前（例 image-1.jpg）にしてください',
      ]);
    });

    it('開始ボタンはちょうど 1 つ', () => {
      const message = 'lp.blocks: 開始ボタン（type "button"）はちょうど 1 つ置いてください';
      expect(errors(lp({ blocks: [{ type: 'howTo' }] }))).toEqual([message]);
      expect(errors(blocks({ type: 'button', text: 'もう 1 つ' }))).toEqual([message]);
      expect(errors(blocks({ type: 'button', text: 'a' }, { type: 'button', text: 'b' }))).toEqual([
        message,
      ]);
    });

    it.each([
      ['20 文字', 'あ'.repeat(20), true],
      ['21 文字', 'あ'.repeat(21), false],
      ['0 文字', '', false],
    ])('開始ボタンの文言 %s', (_name, text, ok) => {
      expect(parseAr360Config(lp({ blocks: [{ type: 'button', text }] })).ok).toBe(ok);
    });
  });
});
