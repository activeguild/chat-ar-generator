import { describe, expect, it } from 'vitest';
import {
  type Ar360Config,
  hasDecoys,
  keepOmitted,
  keptNotice,
  OBJECT_SHAPES,
  parseAr360Config,
  STEP_ICONS,
} from './config';
import { sameConfig } from './editing';

const valid: Ar360Config = {
  title: '夜の森で探そう',
  description: '周りに隠れた光を見つけよう',
  background: { type: 'scene', scene: 'magic-forest' },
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

  it('形は 28 種類（基本形状 9 種類・平たい形 9 種類・風船・プレゼント箱・クリスマスツリー・だるま・ケーキ・宝箱・雪だるま・優勝カップ・家・車。R5・決定 143・186・204・216・animal-shapes.md の R1・balloon-shape.md の R1・gift-shape.md の R1・christmas-tree-shape.md の R1・daruma-shape.md の R1・cake-shape.md の R1・treasure-chest-shape.md の R1・snowman-shape.md の R1・trophy-shape.md の R1・house-shape.md の R1）', () => {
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
      'heart',
      'star',
      'crescent',
      'gem',
      'coin',
      'flower',
      'arrow',
      'fish',
      'bird',
      'balloon',
      'gift',
      'christmasTree',
      'daruma',
      'cake',
      'treasureChest',
      'snowman',
      'trophy',
      'house',
      'car',
    ]);
  });

  it.each([
    'heart',
    'star',
    'crescent',
    'gem',
    'coin',
    'flower',
    'arrow',
    'fish',
    'bird',
    'balloon',
    'gift',
    'christmasTree',
    'daruma',
    'cake',
    'treasureChest',
    'snowman',
    'trophy',
    'house',
    'car',
  ])('形 %s のオブジェクトを受け付ける', (shape) => {
    const config = { ...valid, objects: [{ shape, color: '#FF6FA8', label: '' }] };
    expect(parseAr360Config(config)).toEqual({ ok: true, config });
  });

  it('定義の無い形は、直し方の分かる誤りで断る', () => {
    const result = parseAr360Config({
      ...valid,
      objects: [{ shape: 'medal', color: '#FFFFFF', label: '' }],
    });
    expect(result.ok).toBe(false);
    expect(result.ok ? [] : result.errors).toEqual([
      expect.stringMatching(
        /^objects\.0\.shape: .*heart.*star.*crescent.*gem.*coin.*flower.*arrow.*fish.*bird.*balloon.*gift.*christmasTree.*daruma.*cake.*treasureChest.*snowman.*trophy.*house.*car/,
      ),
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
    ['らせん・距離 1', { layout: { type: 'spiral', distance: 1 } }, true],
    ['らせん・距離 20', { layout: { type: 'spiral', distance: 20 } }, true],
    ['らせん・距離 0.9', { layout: { type: 'spiral', distance: 0.9 } }, false],
    ['らせん・距離 20.1', { layout: { type: 'spiral', distance: 20.1 } }, false],
    ['らせん・距離なし', { layout: { type: 'spiral' } }, false],
    ['らせんに種', { layout: { type: 'spiral', distance: 5, seed: 1 } }, false],
    ['らせんに幅', { layout: { type: 'spiral', distance: 5, width: 90 } }, false],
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

  it('らせんでは、オブジェクトに方角・距離を書けない', () => {
    const [first, ...rest] = valid.objects;
    const result = parseAr360Config({
      ...valid,
      layout: { type: 'spiral', distance: 5 },
      objects: [{ ...first, azimuth: 90 }, ...rest],
    });
    expect(result.ok ? [] : result.errors).toEqual([
      'objects.0: 方角と距離は配置が manual のときだけ書けます',
    ]);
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
    ['未知の形', { shape: 'moon' }, false],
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
    ['光らせる', { glow: true }, true],
    ['光らせない', { glow: false }, true],
    ['周りを回る ゆっくり', { orbit: 'slow' }, true],
    ['周りを回る ふつう', { orbit: 'normal' }, true],
    ['周りを回る はやい', { orbit: 'fast' }, true],
    ['揺れ方 ふわふわ浮く', { motion: 'float' }, true],
    ['揺れ方 弾む', { motion: 'bounce' }, true],
    ['揺れ方 左右に揺れる', { motion: 'sway' }, true],
    ['揺れ方 脈打つ', { motion: 'pulse' }, true],
    ['揺れ方 揺れない', { motion: 'still' }, true],
  ])('オブジェクトの%s', (_name, patch, ok) => {
    const objects = [{ ...valid.objects[0], ...patch }];
    expect(parseAr360Config({ ...valid, objects }).ok).toBe(ok);
  });

  it('はずれかが真偽値でなければ、項目の場所つきで断る', () => {
    const objects = [{ ...valid.objects[0], decoy: 'yes' }];
    const result = parseAr360Config({ ...valid, objects });
    expect(result).toEqual({ ok: false, errors: ['objects.0.decoy: boolean にしてください'] });
  });

  it('見つけるゲームで、すべての物がはずれなら断る（探す物が 1 つでもあればよい）', () => {
    const withDecoys = (findGame: boolean, ...decoys: boolean[]) =>
      parseAr360Config({
        ...valid,
        objects: decoys.map((decoy) => ({ ...valid.objects[0], decoy })),
        features: { ...valid.features, findGame, completion: { type: 'none' } },
        ui: { ...valid.ui, counter: 'none', reticle: false },
      });
    expect(withDecoys(true, true, true)).toEqual({
      ok: false,
      errors: [
        'objects: 探す物が 1 つもありません。はずれ（decoy）でない物を 1 つ以上にしてください',
      ],
    });
    expect(withDecoys(true, true, false).ok).toBe(true);
    // OFF の間、はずれは効かない
    expect(withDecoys(false, true, true).ok).toBe(true);
  });

  it('はずれが効くのは見つけるゲームが ON のときだけ', () => {
    const base = valid.objects[0] as Ar360Config['objects'][number];
    const config = (findGame: boolean, decoy?: boolean) => ({
      ...valid,
      features: { ...valid.features, findGame },
      objects: [base, { ...base, decoy }],
    });
    expect(hasDecoys(config(true, true))).toBe(true);
    expect(hasDecoys(config(true, false))).toBe(false);
    expect(hasDecoys(config(true))).toBe(false);
    expect(hasDecoys(config(false, true))).toBe(false);
  });

  it('光らせるかが真偽値でなければ、項目の場所つきで断る', () => {
    const objects = [{ ...valid.objects[0], glow: 'yes' }];
    const result = parseAr360Config({ ...valid, objects });
    expect(result).toEqual({ ok: false, errors: ['objects.0.glow: boolean にしてください'] });
  });

  it.each([true, 'left', ''])('周りを回る速さが %j なら、項目の場所つきで断る', (orbit) => {
    const result = parseAr360Config({ ...valid, objects: [{ ...valid.objects[0], orbit }] });
    expect(result).toEqual({ ok: false, errors: [expect.stringMatching(/^objects\.0\.orbit: /)] });
  });

  it.each([true, 'shake', ''])('揺れ方が %j なら、項目の場所つきで断る', (motion) => {
    const result = parseAr360Config({ ...valid, objects: [{ ...valid.objects[0], motion }] });
    expect(result).toEqual({ ok: false, errors: [expect.stringMatching(/^objects\.0\.motion: /)] });
  });

  it.each(['above-clouds', 'sakura-day'])('用意した景色 %s の背景を受け付ける', (scene) => {
    const config = { ...valid, background: { type: 'scene', scene } };
    expect(parseAr360Config(config)).toEqual({ ok: true, config });
  });

  it.each([
    ['一覧に無い景色', { type: 'scene', scene: 'moon-base' }],
    ['景色の id が無い', { type: 'scene' }],
    ['景色と画像の両方', { type: 'scene', scene: 'sakura-day', file: 'image-1.jpg' }],
    ['定義の無い種類', { type: 'video', file: 'image-1.jpg' }],
    ['背景が null', null],
  ])('%s は、項目の場所つきで断る', (_name, background) => {
    const result = parseAr360Config({ ...valid, background });
    expect(result).toEqual({ ok: false, errors: [expect.stringMatching(/^background/)] });
  });

  it('色で描く背景は、景色を選んで書き直すように返す（scene-background.md の R4）', () => {
    const background = { type: 'procedural', sky: { top: '#000000' } };
    expect(parseAr360Config({ ...valid, background })).toEqual({
      ok: false,
      errors: [
        'background: 色で描く背景（type "procedural"。空・山並み・海・街並み・虹など）は使えません。{ "type": "scene", "scene": 景色の id } で、ユーザーの話した場面に合う景色を選んでください',
      ],
    });
  });

  it('色で描く背景を写しただけのときに別の景色を選ばないよう、いまの背景を伝える', () => {
    const { config } = parseAr360Config(valid) as { config: Ar360Config };
    const result = parseAr360Config({ ...valid, background: { type: 'procedural' } }, config);
    expect(result).toEqual({
      ok: false,
      errors: [
        'background: 色で描く背景（type "procedural"。空・山並み・海・街並み・虹など）は使えません。いまの背景は {"type":"scene","scene":"magic-forest"} に替わっています。背景を変える依頼でなければ、これをそのまま書いてください。変える依頼なら、{ "type": "scene", "scene": 景色の id } で、ユーザーの話した場面に合う景色を選んでください',
      ],
    });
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
    const at = (azimuth: number) => ({
      layout: { type: 'manual' },
      objects: [{ ...valid.objects[0], azimuth, distance: 5 }],
    });
    expect(errors(at(360))).toEqual(['objects.0.azimuth: 360 未満にしてください']);
    expect(errors(at(-1))).toEqual(['objects.0.azimuth: 0 以上にしてください']);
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
    // 編集画面で数の欄を空にしたとき（NaN）も、数を求めていると分かる文にする
    expect(errors({ layout: { type: 'ring', distance: Number.NaN } })).toEqual([
      'layout.distance: 数にしてください',
    ]);
    expect(errors({ layout: { type: 'ring', distance: '5' } })).toEqual([
      'layout.distance: 数にしてください',
    ]);
    const lpText = (textColor: string) => ({ lp: { ...valid.lp, textColor } });
    expect(errors(lpText('red'))).toEqual(['lp.textColor: #RRGGBB の形にしてください']);
    expect(errors(lpText('x#FFFFFF'))).toHaveLength(1);
    expect(errors(lpText('#FFFFFFx'))).toHaveLength(1);
    expect(errors(lpText('#fFa012'))).toEqual([]);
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

  it('音のボタンは、環境音が無ければ、立体音響か花火が ON のときだけ', () => {
    const check = (spatialAudio: boolean, fireworks: boolean, sound: string) =>
      parseAr360Config({
        ...valid,
        features: { ...valid.features, spatialAudio, fireworks },
        ui: { ...valid.ui, sound },
      });
    expect(check(false, false, 'top')).toEqual({
      ok: false,
      errors: [
        'ui.sound: 音のボタンは立体音響・花火・環境音・押したときの音・クリアの音のどれかを ON にしたときだけ出せます',
      ],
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

describe('プリセット（R24）', () => {
  it.each(['showcase', 'treasureHunt', 'seasonal', 'celebration', 'skyFireworks'])(
    '%s を受け付ける',
    (preset) => {
      const result = parseAr360Config({ ...valid, preset });
      expect(result).toEqual({ ok: true, config: { ...valid, preset } });
    },
  );

  it('無い設定も受け付ける（既存のプロジェクト）', () => {
    const result = parseAr360Config(valid);
    expect(result.ok && result.config.preset).toBeUndefined();
  });

  it('定義の無いプリセットは断る', () => {
    const result = parseAr360Config({ ...valid, preset: 'portal' });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.errors[0]).toMatch(/^preset: /);
  });
});

describe('keptNotice', () => {
  const snow = { type: 'snow' as const, colors: ['#FFFFFF'], amount: 'few' as const };
  const configWith = (extra: Partial<Ar360Config>) => ({ ...(valid as Ar360Config), ...extra });
  const withAmbient = (config: Ar360Config, ambient: Ar360Config['features']['ambient']) => ({
    ...config,
    features: { ...config.features, ambient },
  });

  it('前の値を引き継いだ項目を Claude に伝える（消したつもりで残るのを防ぐ。決定 121）', () => {
    const previous = withAmbient(configWith({ preset: 'treasureHunt' }), snow);
    expect(keptNotice(previous, valid as Ar360Config)).toBe(
      'preset（treasureHunt）と features.ambient（snow）は書かれていなかったので、前の値を残しました。周囲の演出を消すときは features.ambient に { "type": "none" } を書いてください。',
    );
    expect(keptNotice(configWith({ preset: 'seasonal' }), valid as Ar360Config)).toBe(
      'preset（seasonal）は書かれていなかったので、前の値を残しました。',
    );
    expect(keptNotice(withAmbient(configWith({}), snow), valid as Ar360Config)).toBe(
      'features.ambient（snow）は書かれていなかったので、前の値を残しました。周囲の演出を消すときは features.ambient に { "type": "none" } を書いてください。',
    );
  });

  it('プリセットを変えた書き出しでは、書き忘れた周囲の演出を引き継がない（決定 131）', () => {
    const seasonalSnow = withAmbient(configWith({ preset: 'seasonal' }), snow);
    const celebration = configWith({ preset: 'celebration' });
    expect(keepOmitted(seasonalSnow, celebration)).toEqual(celebration);
    // 消えたことを Claude に伝える（残すつもりなら書き直せるように）
    expect(keptNotice(seasonalSnow, celebration)).toBe(
      'preset を変えたので、書かれていなかった features.ambient（snow）は引き継がず、演出なしにしました。残すときは features.ambient を書いてください。',
    );
    // 前が「なし」なら伝えない
    expect(
      keptNotice(withAmbient(configWith({ preset: 'seasonal' }), { type: 'none' }), celebration),
    ).toBe('');
    // preset の無い設定は showcase から始めたものとみなす（決定 120）
    const oldSnow = withAmbient(configWith({}), snow);
    expect(keepOmitted(oldSnow, celebration)).toEqual(celebration);
    expect(keepOmitted(oldSnow, configWith({ preset: 'showcase' }))).toEqual(
      withAmbient(configWith({ preset: 'showcase' }), snow),
    );
    // 同じプリセットのまま・preset も書き忘れたときは引き継ぐ
    expect(keepOmitted(seasonalSnow, configWith({ preset: 'seasonal' }))).toEqual(seasonalSnow);
    expect(keepOmitted(seasonalSnow, valid as Ar360Config)).toEqual(seasonalSnow);
  });

  it('引き継ぐものが無いときは空文字', () => {
    const previous = withAmbient(configWith({ preset: 'treasureHunt' }), snow);
    expect(keptNotice(null, valid as Ar360Config)).toBe('');
    expect(keptNotice(configWith({}), valid as Ar360Config)).toBe('');
    expect(keptNotice(previous, previous)).toBe('');
    expect(keptNotice(previous, withAmbient(previous, { type: 'none' }))).toBe('');
    // 前の演出が「なし」なら、引き継いでも何も出ていないので伝えない（決定 122）
    expect(keptNotice(withAmbient(configWith({}), { type: 'none' }), valid as Ar360Config)).toBe(
      '',
    );
  });
});

describe('周囲の演出（R25）', () => {
  const withAmbient = (ambient: unknown) => ({
    ...valid,
    features: { ...valid.features, ambient },
  });

  it.each([
    'snow',
    'petals',
    'confetti',
    'sparkle',
    'bubbles',
    'hearts',
    'leaves',
    'notes',
    'stars',
    'rain',
    'lanterns',
    'butterflies',
    'fireflies',
    'shootingStars',
    'rosePetals',
    'feathers',
    'balloons',
  ])('種類 %s を受け付ける', (type) => {
    const ambient = { type, colors: ['#FFFFFF'], amount: 'normal' };
    expect(parseAr360Config(withAmbient(ambient))).toEqual({
      ok: true,
      config: withAmbient(ambient),
    });
  });

  it('「なし」は色と量を持たない', () => {
    expect(parseAr360Config(withAmbient({ type: 'none' })).ok).toBe(true);
    expect(
      parseAr360Config(withAmbient({ type: 'none', colors: ['#FFFFFF'], amount: 'few' })).ok,
    ).toBe(false);
  });

  it('無い設定も受け付ける（既存のプロジェクト）', () => {
    const result = parseAr360Config(valid);
    expect(result.ok && result.config.features.ambient).toBeUndefined();
  });

  it.each(['few', 'normal', 'many'])('量 %s を受け付ける', (amount) => {
    expect(parseAr360Config(withAmbient({ type: 'snow', colors: ['#FFFFFF'], amount })).ok).toBe(
      true,
    );
  });

  it('色は 1〜3 色', () => {
    const colors = (n: number) =>
      withAmbient({ type: 'confetti', colors: Array(n).fill('#FF0000'), amount: 'normal' });
    expect(parseAr360Config(colors(1)).ok).toBe(true);
    expect(parseAr360Config(colors(3)).ok).toBe(true);
    expect(parseAr360Config(colors(0))).toEqual({
      ok: false,
      errors: ['features.ambient.colors: 1 個以上にしてください'],
    });
    expect(parseAr360Config(colors(4))).toEqual({
      ok: false,
      errors: ['features.ambient.colors: 3 個以下にしてください'],
    });
  });

  it('色は #RRGGBB', () => {
    expect(
      parseAr360Config(withAmbient({ type: 'snow', colors: ['#GGGGGG'], amount: 'few' })),
    ).toEqual({ ok: false, errors: ['features.ambient.colors.0: #RRGGBB の形にしてください'] });
  });

  it.each([
    ['種類', { type: 'fog', colors: ['#FFFFFF'], amount: 'few' }],
    ['量', { type: 'snow', colors: ['#FFFFFF'], amount: 'lots' }],
  ])('定義の無い%sは断る', (_name, ambient) => {
    const result = parseAr360Config(withAmbient(ambient));
    expect(result.ok).toBe(false);
    expect(!result.ok && result.errors[0]).toMatch(/^features\.ambient/);
  });
});

describe('撮影ボタン（R26）', () => {
  const withPhoto = (photo: unknown) => ({ ...valid, ui: { ...valid.ui, photo } });

  it.each(['none', 'top', 'bottom'])('場所 %s を受け付ける', (photo) => {
    expect(parseAr360Config(withPhoto(photo))).toEqual({ ok: true, config: withPhoto(photo) });
  });

  it('どの機能とも組み合わせられる（機能がすべて OFF でも出せる）', () => {
    const off = {
      ...valid,
      features: { findGame: false, spatialAudio: false, fireworks: false, walking: false },
      ui: {
        compass: 'none',
        viewToggle: 'none',
        sound: 'none',
        recenter: 'none',
        counter: 'none',
        reticle: false,
        photo: 'top',
      },
    };
    expect(parseAr360Config(off).ok).toBe(true);
  });

  it('無い設定も受け付ける（既存のプロジェクト。決定 156）', () => {
    const result = parseAr360Config(valid);
    expect(result.ok && result.config.ui.photo).toBeUndefined();
  });

  it('定義の無い場所は断る', () => {
    const result = parseAr360Config(withPhoto('left'));
    expect(result.ok).toBe(false);
    expect(!result.ok && result.errors).toEqual([
      expect.stringMatching(/^ui\.photo: .*'none' \| 'top' \| 'bottom'/),
    ]);
  });

  it('書き忘れたら前の値を残し、残したことと消し方を Claude に伝える（決定 156）', () => {
    const previous: Ar360Config = { ...valid, ui: { ...valid.ui, photo: 'bottom' } };
    expect(keepOmitted(previous, valid)).toEqual(previous);
    expect(keptNotice(previous, valid)).toBe(
      'ui.photo（bottom）は書かれていなかったので、前の値を残しました。撮影ボタンを消すときは ui.photo に "none" を書いてください。',
    );
    const withPreset: Ar360Config = { ...previous, preset: 'celebration' };
    expect(keptNotice(withPreset, valid)).toBe(
      'preset（celebration）と ui.photo（bottom）は書かれていなかったので、前の値を残しました。撮影ボタンを消すときは ui.photo に "none" を書いてください。',
    );
  });

  it('周囲の演出と一緒に省いたとき・プリセットを変えたときの知らせ（決定 163）', () => {
    const snow = { type: 'snow' as const, colors: ['#FFFFFF'], amount: 'few' as const };
    const previous: Ar360Config = {
      ...valid,
      preset: 'seasonal',
      features: { ...valid.features, ambient: snow },
      ui: { ...valid.ui, photo: 'bottom' },
    };
    expect(keptNotice(previous, { ...valid, preset: 'seasonal' })).toBe(
      'features.ambient（snow）と ui.photo（bottom）は書かれていなかったので、前の値を残しました。周囲の演出を消すときは features.ambient に { "type": "none" } を書いてください。撮影ボタンを消すときは ui.photo に "none" を書いてください。',
    );
    // プリセットを変えても撮影ボタンは引き継ぐ（プリセットは撮影ボタンを持たない）。演出は引き継がない
    const celebration: Ar360Config = { ...valid, preset: 'celebration' };
    expect(keepOmitted(previous, celebration)).toEqual({
      ...celebration,
      ui: { ...valid.ui, photo: 'bottom' },
    });
    expect(keptNotice(previous, celebration)).toBe(
      'ui.photo（bottom）は書かれていなかったので、前の値を残しました。撮影ボタンを消すときは ui.photo に "none" を書いてください。preset を変えたので、書かれていなかった features.ambient（snow）は引き継がず、演出なしにしました。残すときは features.ambient を書いてください。',
    );
  });

  it('書いてあればその値にする。前が「出さない」なら引き継いでも伝えない', () => {
    const previous: Ar360Config = { ...valid, ui: { ...valid.ui, photo: 'bottom' } };
    const none: Ar360Config = { ...valid, ui: { ...valid.ui, photo: 'none' } };
    const top: Ar360Config = { ...valid, ui: { ...valid.ui, photo: 'top' } };
    expect(keepOmitted(previous, none)).toEqual(none);
    expect(keptNotice(previous, none)).toBe('');
    expect(keepOmitted(previous, top)).toEqual(top);
    expect(keptNotice(previous, top)).toBe('');
    expect(keepOmitted(none, valid)).toEqual(none);
    expect(keptNotice(none, valid)).toBe('');
    expect(keepOmitted(valid, valid)).toEqual(valid);
  });
});

describe('クリアのメッセージ（R27）', () => {
  const message = {
    type: 'message' as const,
    heading: 'クリアおめでとう！',
    text: '受付で\n見せてください',
  };
  const withCompletion = (completion: unknown, findGame = true) => ({
    ...valid,
    features: { ...valid.features, findGame, completion },
  });
  const withMessage: Ar360Config = withCompletion(message) as Ar360Config;

  it('見出しと文（改行入り）のメッセージと「なし」を受け付ける', () => {
    expect(parseAr360Config(withMessage)).toEqual({ ok: true, config: withMessage });
    const none = withCompletion({ type: 'none' });
    expect(parseAr360Config(none)).toEqual({ ok: true, config: none });
  });

  it('文字数の境界（見出し 1〜20・文 0〜120）', () => {
    const at = (heading: string, text: string) =>
      parseAr360Config(withCompletion({ type: 'message', heading, text }));
    expect(at('あ', '').ok).toBe(true);
    expect(at('あ'.repeat(20), 'い'.repeat(120)).ok).toBe(true);
    expect(at('', '')).toEqual({
      ok: false,
      errors: ['features.completion.heading: 1 文字以上にしてください'],
    });
    expect(at('あ'.repeat(21), '')).toEqual({
      ok: false,
      errors: ['features.completion.heading: 20 文字以下にしてください'],
    });
    expect(at('あ', 'い'.repeat(121))).toEqual({
      ok: false,
      errors: ['features.completion.text: 120 文字以下にしてください'],
    });
  });

  it('定義の無い種類・足りない項目・余分な項目は断る', () => {
    for (const completion of [
      { type: 'coupon', heading: 'a', text: '' },
      { type: 'message', heading: 'a' },
      { type: 'none', heading: 'a' },
    ]) {
      const result = parseAr360Config(withCompletion(completion));
      expect(result.ok).toBe(false);
      expect(!result.ok && result.errors[0]).toMatch(/^features\.completion/);
    }
  });

  it('見つけるゲームが OFF ならメッセージは断る（「なし」は通す。決定 169）', () => {
    const off = {
      ...withCompletion(message, false),
      ui: { ...valid.ui, counter: 'none', reticle: false },
    };
    expect(parseAr360Config(off)).toEqual({
      ok: false,
      errors: [
        'features.completion: クリアのメッセージは見つけるゲームを ON にしたときだけ出せます',
      ],
    });
    const offNone = { ...off, features: { ...off.features, completion: { type: 'none' } } };
    expect(parseAr360Config(offNone).ok).toBe(true);
  });

  it('無い設定も受け付ける（既存のプロジェクト）', () => {
    const result = parseAr360Config(valid);
    expect(result.ok && result.config.features.completion).toBeUndefined();
  });

  it('書き忘れたら前の値を残し、残したことと消し方を Claude に伝える', () => {
    expect(keepOmitted(withMessage, valid)).toEqual(withMessage);
    expect(keptNotice(withMessage, valid)).toBe(
      'features.completion（message）は書かれていなかったので、前の値を残しました。クリアのメッセージを消すときは features.completion に { "type": "none" } を書いてください。',
    );
  });

  it('プリセットを変えた書き出しでも、見つけるゲームが ON なら引き継ぐ（決定 173）', () => {
    const previous: Ar360Config = { ...withMessage, preset: 'treasureHunt' };
    const next: Ar360Config = { ...valid, preset: 'celebration' };
    expect(keepOmitted(previous, next)).toEqual({
      ...next,
      features: { ...next.features, completion: message },
    });
    expect(keptNotice(previous, next)).toBe(
      'features.completion（message）は書かれていなかったので、前の値を残しました。クリアのメッセージを消すときは features.completion に { "type": "none" } を書いてください。',
    );
  });

  it('見つけるゲームを OFF にした書き出しでは引き継がず、伝えない（決定 169）', () => {
    const off: Ar360Config = {
      ...valid,
      features: { ...valid.features, findGame: false },
      ui: { ...valid.ui, counter: 'none', reticle: false },
    };
    expect(keepOmitted(withMessage, off)).toEqual(off);
    expect(keptNotice(withMessage, off)).toBe('');
  });

  it('書いてあればその値にする。前が「なし」なら引き継いでも伝えない', () => {
    const none = withCompletion({ type: 'none' }) as Ar360Config;
    expect(keepOmitted(withMessage, none)).toEqual(none);
    expect(keptNotice(withMessage, none)).toBe('');
    expect(keepOmitted(none, valid)).toEqual(none);
    expect(keptNotice(none, valid)).toBe('');
  });

  it('撮影ボタンと一緒に省いたときはまとめて伝える', () => {
    const previous: Ar360Config = { ...withMessage, ui: { ...valid.ui, photo: 'bottom' } };
    expect(keptNotice(previous, valid)).toBe(
      'ui.photo（bottom）と features.completion（message）は書かれていなかったので、前の値を残しました。撮影ボタンを消すときは ui.photo に "none" を書いてください。クリアのメッセージを消すときは features.completion に { "type": "none" } を書いてください。',
    );
  });
});

describe('クリアのカードのコード（find-game-clear-code.md）', () => {
  const withCode = (code?: string): Ar360Config => ({
    ...valid,
    features: {
      ...valid.features,
      findGame: true,
      completion: {
        type: 'message',
        heading: 'クリア！',
        text: '',
        ...(code !== undefined && { code }),
      },
    },
  });

  it('20 文字までの 1 行と、空を受け付ける（R1）', () => {
    for (const code of ['AKI-2026', 'あ'.repeat(20), '']) {
      expect(parseAr360Config(withCode(code))).toEqual({ ok: true, config: withCode(code) });
    }
  });

  it.each([
    ['A'.repeat(21), '20 文字以下にしてください'],
    ['A\nB', '改行の入った文字・空白だけの文字は使えません'],
    ['　 ', '改行の入った文字・空白だけの文字は使えません'],
  ])('%j は断る（R1）', (code, reason) => {
    expect(parseAr360Config(withCode(code))).toEqual({
      ok: false,
      errors: [`features.completion.code: ${reason}`],
    });
  });

  it.each([
    'AKI-2026\u200B',
    'AKI\u00A02026',
    'AKI\u20092026',
    'AKI\u0002-2026',
    'AKI\uFE0F2026',
    '\uFE0FAKI',
    'さくら★\u200D',
    '👨\u200D🍳',
    '\u3164',
    'さくら\uFE0F',
    'ＡＫＩ\uFE0F',
    '❤\uFE0F\uFE0F',
    'AKI\uFFF9',
    'AKI-2026\uFFFC',
    'AKI\uD83D',
    '\u1112\u1161\u11AB',
    '\u2800',
  ])('見ても分からない文字の入った %j は、理由を出して断る（R1）', (code) => {
    expect(parseAr360Config(withCode(code))).toEqual({
      ok: false,
      errors: [
        'features.completion.code: 目に見えない文字や特殊な空白が入っています。貼り付けずに、キーボードで打ち直してください',
      ],
    });
  });

  it.each([
    'AKI 2026',
    '秋　祭り',
    '★AKI–2026♪',
    'ＡＫＩ￥１',
    '❤\uFE0F🎉👍🏽',
    '⭐\uFE0FAKI',
    '1\uFE0F\u20E32\uFE0F\u20E3',
    'ÉTÉ+₂½',
    'がんばれ',
    '\uFA19社',
    '渡邉\u{E0100}',
    '벚꽃',
  ])('見えている文字だけの %j は通す（R1）', (code) => {
    expect(parseAr360Config(withCode(code))).toEqual({ ok: true, config: withCode(code) });
  });

  it('とても長い文字でも、すぐに断る', () => {
    const code = `${'❤漢1'.repeat(5000)}\u200B`;
    const started = performance.now();
    expect(parseAr360Config(withCode(code)).ok).toBe(false);
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it('コードだけを書き忘れたら前の値を残し、残したことと消し方を伝える（R6）', () => {
    const next = withCode();
    expect(keepOmitted(withCode('AKI-2026'), next)).toEqual(withCode('AKI-2026'));
    expect(keptNotice(withCode('AKI-2026'), next)).toBe(
      'features.completion.code（AKI-2026）は書かれていなかったので、前の値を残しました。クリアのカードのコードを消すときは features.completion.code に "" を書いてください。',
    );
  });

  it('メッセージを丸ごと書き忘れたら、コードも含めて残し、メッセージのことだけを伝える（R6）', () => {
    const next: Ar360Config = { ...valid, features: { ...valid.features, findGame: true } };
    expect(keepOmitted(withCode('AKI-2026'), next)).toEqual(withCode('AKI-2026'));
    expect(keptNotice(withCode('AKI-2026'), next)).toBe(
      'features.completion（message）は書かれていなかったので、前の値を残しました。クリアのメッセージを消すときは features.completion に { "type": "none" } を書いてください。',
    );
  });

  it('消す・書き換える・メッセージをやめる・前にコードが無いなら、残さず伝えない（R6）', () => {
    const none: Ar360Config = {
      ...valid,
      features: { ...valid.features, findGame: true, completion: { type: 'none' } },
    };
    for (const [previous, next] of [
      [withCode('AKI-2026'), withCode('')],
      [withCode('AKI-2026'), withCode('HARU')],
      [withCode('AKI-2026'), none],
      [withCode(), withCode()],
      [none, withCode()],
    ] as const) {
      expect(keepOmitted(previous, next)).toEqual(next);
      expect(keptNotice(previous, next)).toBe('');
    }
    // 空を引き継いでも、カードには出ていないので伝えない
    expect(keptNotice(withCode(''), withCode())).toBe('');
  });

  /** コードと、こすって出す（docs/specs/find-game-scratch-code.md） */
  const withScratch = (
    codeScratch?: unknown,
    code: string | undefined = 'AKI-2026',
  ): Ar360Config => {
    const base = withCode(code);
    const completion = {
      ...base.features.completion,
      ...(codeScratch !== undefined && { codeScratch }),
    };
    return { ...base, features: { ...base.features, completion } } as Ar360Config;
  };
  const SCRATCH_KEPT =
    'features.completion.codeScratch（true）は書かれていなかったので、前の値を残しました。コードを始めから見せるときは features.completion.codeScratch に false を書いてください。';

  it('こすって出すかは真偽値だけを受け付け、コードが空でも断らない（find-game-scratch-code.md の R1）', () => {
    for (const config of [withScratch(true), withScratch(false), withScratch(true, '')]) {
      expect(parseAr360Config(config)).toEqual({ ok: true, config });
    }
    const wrong = parseAr360Config(withScratch('yes'));
    expect(wrong.ok).toBe(false);
    expect(!wrong.ok && wrong.errors).toEqual([
      expect.stringContaining('features.completion.codeScratch: '),
    ]);
  });

  it('こすって出すかだけを書き忘れたら前の値を残し、残したことと消し方を伝える（同 R10）', () => {
    expect(keepOmitted(withScratch(true), withScratch())).toEqual(withScratch(true));
    expect(keptNotice(withScratch(true), withScratch())).toBe(SCRATCH_KEPT);
    // 別のコードに書き換えたとき
    const next = withScratch(undefined, 'HARU');
    expect(keepOmitted(withScratch(true), next)).toEqual(withScratch(true, 'HARU'));
    expect(keptNotice(withScratch(true), next)).toBe(SCRATCH_KEPT);
  });

  it('コードと両方を書き忘れたら、両方残して両方伝える（同 R10）', () => {
    expect(keepOmitted(withScratch(true), withCode())).toEqual(withScratch(true));
    expect(keptNotice(withScratch(true), withCode())).toBe(
      'features.completion.code（AKI-2026）と features.completion.codeScratch（true）は書かれていなかったので、前の値を残しました。クリアのカードのコードを消すときは features.completion.code に "" を書いてください。コードを始めから見せるときは features.completion.codeScratch に false を書いてください。',
    );
  });

  it('やめる・コードを消す・前が OFF・メッセージをやめるなら、伝えない（同 R10）', () => {
    const none = {
      ...valid,
      features: { ...valid.features, findGame: true, completion: { type: 'none' } },
    } as Ar360Config;
    for (const [previous, next] of [
      [withScratch(true), withScratch(false)],
      [withScratch(true), none],
      [none, withScratch()],
      [withScratch(), withScratch()],
    ] as const) {
      expect(keepOmitted(previous, next)).toEqual(next);
      expect(keptNotice(previous, next)).toBe('');
    }
    expect(keptNotice(withScratch(false), withScratch())).toBe('');
  });

  it('コードが空のままでも前の値を残し、効かない間は伝えない（同 R10）', () => {
    const early = withScratch(true, '');
    expect(keepOmitted(early, withCode())).toEqual(early);
    expect(keptNotice(early, withCode())).toBe('');
    // コードを消したとき。後でコードを書けば、また面が出る
    expect(keepOmitted(withScratch(true), withCode(''))).toEqual(early);
    expect(keptNotice(withScratch(true), withCode(''))).toBe('');
    expect(keptNotice(early, withCode('HARU'))).toBe(SCRATCH_KEPT);
  });

  it('こすって出さない設定は、無いのと同じとみなす（同 R10）', () => {
    expect(sameConfig(withScratch(false), withScratch())).toBe(true);
    expect(sameConfig(withScratch(false, ''), withCode())).toBe(true);
    expect(sameConfig(withScratch(true), withScratch())).toBe(false);
  });
});

describe('LP の注意書き（R13・決定 188）', () => {
  const withNote = (text: string) => ({
    ...valid,
    lp: {
      ...valid.lp,
      blocks: [
        { type: 'button', text: '始める' },
        { type: 'note', text },
      ],
    },
  });

  it('開始ボタンの下にも置け、改行を含む 1〜200 文字を受け付ける', () => {
    const config = withNote('※ 周りに気をつけて体験してください。\n© 2026 サンプル');
    expect(parseAr360Config(config)).toEqual({ ok: true, config });
    expect(parseAr360Config(withNote('あ')).ok).toBe(true);
    expect(parseAr360Config(withNote('あ'.repeat(200))).ok).toBe(true);
  });

  it('空・201 文字・余分な項目は断る', () => {
    expect(parseAr360Config(withNote(''))).toEqual({
      ok: false,
      errors: ['lp.blocks.1.text: 1 文字以上にしてください'],
    });
    expect(parseAr360Config(withNote('あ'.repeat(201)))).toEqual({
      ok: false,
      errors: ['lp.blocks.1.text: 200 文字以下にしてください'],
    });
    const extra = {
      ...valid,
      lp: {
        ...valid.lp,
        blocks: [
          { type: 'button', text: '始める' },
          { type: 'note', text: 'a', size: 'small' },
        ],
      },
    };
    expect(parseAr360Config(extra).ok).toBe(false);
  });
});

describe('LP の区切り線（R13・決定 206）', () => {
  const withDivider = (divider: unknown) => ({
    ...valid,
    lp: {
      ...valid.lp,
      blocks: [
        { type: 'heading', text: '見出し', size: 'large' },
        divider,
        { type: 'button', text: '始める' },
      ],
    },
  });

  it('項目の無い区切り線を、部品の間に置ける', () => {
    const config = withDivider({ type: 'divider' });
    expect(parseAr360Config(config)).toEqual({ ok: true, config });
  });

  it('項目を書いた区切り線は断る', () => {
    const result = parseAr360Config(withDivider({ type: 'divider', text: 'x' }));
    expect(result.ok).toBe(false);
    expect(result.ok ? [] : result.errors).toEqual([
      expect.stringMatching(/^lp\.blocks\.1: .*text/),
    ]);
  });
});

describe('LP の共有ボタン（lp-share-button.md の R1）', () => {
  const withShare = (share: unknown) => ({
    ...valid,
    lp: { ...valid.lp, blocks: [{ type: 'button', text: '始める' }, share] },
  });

  it('1〜20 文字の文言で置ける', () => {
    for (const text of ['友', 'あ'.repeat(20)]) {
      const config = withShare({ type: 'share', text });
      expect(parseAr360Config(config)).toEqual({ ok: true, config });
    }
  });

  it.each([
    [{ type: 'share', text: '' }, 'lp.blocks.1.text: 1 文字以上にしてください'],
    [{ type: 'share', text: 'あ'.repeat(21) }, 'lp.blocks.1.text: 20 文字以下にしてください'],
    [{ type: 'share' }, 'lp.blocks.1.text: 必須です'],
  ])('%j は断る', (share, error) => {
    expect(parseAr360Config(withShare(share))).toEqual({ ok: false, errors: [error] });
  });

  it('2 つ置ける（決定 2）', () => {
    const share = { type: 'share', text: '友だちに教える' };
    const config = {
      ...valid,
      lp: { ...valid.lp, blocks: [share, { type: 'button', text: '始める' }, share] },
    };
    expect(parseAr360Config(config)).toEqual({ ok: true, config });
  });

  it('共有ボタンは開始ボタンの代わりにならない', () => {
    const config = {
      ...valid,
      lp: { ...valid.lp, blocks: [{ type: 'share', text: '友だちに教える' }] },
    };
    expect(parseAr360Config(config)).toEqual({
      ok: false,
      errors: ['lp.blocks: 開始ボタン（type "button"）はちょうど 1 つ置いてください'],
    });
  });
});

describe('押したときの演出（ar360-tap-burst.md）', () => {
  const withTap = (tap: unknown) =>
    ({ ...valid, features: { ...valid.features, tap } }) as Ar360Config;
  const NOTICE =
    'features.tap（hearts）は書かれていなかったので、前の値を残しました。押したときの演出を消すときは features.tap に "none" を書いてください。';

  it.each(['none', 'confetti', 'sparkle', 'hearts', 'stars', 'petals', 'notes'])(
    '%s を選べる（R1）',
    (tap) => {
      expect(parseAr360Config(withTap(tap))).toEqual({ ok: true, config: withTap(tap) });
    },
  );

  it('決まった種類のほかは断る（R1）', () => {
    const result = parseAr360Config(withTap('snow'));
    expect(result.ok ? [] : result.errors).toEqual([expect.stringMatching(/^features\.tap: /)]);
  });

  it('省いた書き出しでは、プリセットを変えても前の値を残し、消し方を伝える（R8）', () => {
    expect(keepOmitted(withTap('hearts'), valid)).toEqual(withTap('hearts'));
    expect(keptNotice(withTap('hearts'), valid)).toBe(NOTICE);
    const celebration: Ar360Config = { ...valid, preset: 'celebration' };
    expect(keepOmitted(withTap('hearts'), celebration)).toEqual({
      ...withTap('hearts'),
      preset: 'celebration',
    });
    expect(keptNotice(withTap('hearts'), celebration)).toBe(NOTICE);
  });

  it('書いた値はそのまま使う。前が「出さない」なら伝えない（R8）', () => {
    for (const next of [withTap('none'), withTap('stars')]) {
      expect(keepOmitted(withTap('hearts'), next)).toEqual(next);
      expect(keptNotice(withTap('hearts'), next)).toBe('');
    }
    expect(keepOmitted(withTap('none'), valid)).toEqual(withTap('none'));
    expect(keptNotice(withTap('none'), valid)).toBe('');
  });
});

describe('登場のしかた（ar360-entrance-style.md）', () => {
  const withEntrance = (entrance: unknown) =>
    ({ ...valid, features: { ...valid.features, entrance } }) as Ar360Config;
  const NOTICE =
    'features.entrance（drop）は書かれていなかったので、前の値を残しました。登場のしかたを元のふくらむ動きに戻すときは features.entrance に "pop" を書いてください。';

  it.each(['pop', 'drop', 'rise', 'spin', 'none'])('%s を選べる（R1）', (entrance) => {
    expect(parseAr360Config(withEntrance(entrance))).toEqual({
      ok: true,
      config: withEntrance(entrance),
    });
  });

  it('決まった種類のほかは断る（R1）', () => {
    const result = parseAr360Config(withEntrance('fade'));
    expect(result.ok ? [] : result.errors).toEqual([
      expect.stringMatching(/^features\.entrance: /),
    ]);
  });

  it('省いた書き出しでは、プリセットを変えても前の値を残し、戻し方を伝える（R7）', () => {
    expect(keepOmitted(withEntrance('drop'), valid)).toEqual(withEntrance('drop'));
    expect(keptNotice(withEntrance('drop'), valid)).toBe(NOTICE);
    const celebration: Ar360Config = { ...valid, preset: 'celebration' };
    expect(keepOmitted(withEntrance('drop'), celebration)).toEqual({
      ...withEntrance('drop'),
      preset: 'celebration',
    });
    expect(keptNotice(withEntrance('drop'), celebration)).toBe(NOTICE);
  });

  it('「動きなし」も残して伝える（R7）', () => {
    expect(keepOmitted(withEntrance('none'), valid)).toEqual(withEntrance('none'));
    expect(keptNotice(withEntrance('none'), valid)).toContain('features.entrance（none）は');
  });

  it('書いた値はそのまま使う。前が「ふくらむ」なら伝えない（R7）', () => {
    for (const next of [withEntrance('pop'), withEntrance('rise')]) {
      expect(keepOmitted(withEntrance('drop'), next)).toEqual(next);
      expect(keptNotice(withEntrance('drop'), next)).toBe('');
    }
    expect(keptNotice(withEntrance('pop'), valid)).toBe('');
  });
});

describe('写真の文字（photo-caption.md）', () => {
  const withUi = (ui: object) => ({ ...valid, ui: { ...valid.ui, ...ui } });
  const errorsOf = (value: unknown) => {
    const result = parseAr360Config(value);
    return result.ok ? [] : result.errors;
  };
  const NEEDS_BUTTON =
    'ui.photoCaption: 写真の文字は撮影ボタン（ui.photo）を上か下に出すときだけ入れられます';

  it.each([
    ['top', 'あ'],
    ['bottom', 'あ'.repeat(30)],
    ['bottom', '#春フェス 2026'],
    ['bottom', ''],
  ])('撮影ボタン %s のとき「%s」を受け付ける', (photo, photoCaption) => {
    const config = withUi({ photo, photoCaption });
    expect(parseAr360Config(config)).toEqual({ ok: true, config });
  });

  it('31 文字は断る', () => {
    expect(errorsOf(withUi({ photo: 'top', photoCaption: 'あ'.repeat(31) }))).toEqual([
      'ui.photoCaption: 30 文字以下にしてください',
    ]);
  });

  it.each([
    ['改行（LF）', 'あ\nい'],
    ['改行（CR）', 'あ\rい'],
    ['行の区切り（U+2028）', 'あ\u2028い'],
    ['段落の区切り（U+2029）', 'あ\u2029い'],
    ['半角の空白だけ', '  '],
    ['全角の空白だけ', '　'],
  ])('%s は断る', (_name, photoCaption) => {
    expect(errorsOf(withUi({ photo: 'top', photoCaption }))).toEqual([
      'ui.photoCaption: 改行の入った文字・空白だけの文字は使えません',
    ]);
  });

  it('撮影ボタンを出さないのに文字があれば断る。空なら受け付ける', () => {
    expect(errorsOf(withUi({ photoCaption: 'あ' }))).toEqual([NEEDS_BUTTON]);
    expect(errorsOf(withUi({ photo: 'none', photoCaption: 'あ' }))).toEqual([NEEDS_BUTTON]);
    expect(errorsOf(withUi({ photo: 'none', photoCaption: '' }))).toEqual([]);
    expect(errorsOf(withUi({ photoCaption: '' }))).toEqual([]);
  });

  describe('書き忘れの引き継ぎ', () => {
    const previous = withUi({ photo: 'bottom', photoCaption: '#春フェス' }) as Ar360Config;

    it('撮影ボタンを書いて文字だけ省いたら、前の文字を残して消し方を伝える', () => {
      const next = withUi({ photo: 'top' }) as Ar360Config;
      expect(keepOmitted(previous, next).ui).toEqual({ ...next.ui, photoCaption: '#春フェス' });
      expect(keptNotice(previous, next)).toBe(
        'ui.photoCaption（#春フェス）は書かれていなかったので、前の値を残しました。写真の文字を消すときは ui.photoCaption に "" を書いてください。',
      );
    });

    it('撮影ボタンも文字も省いたら、どちらも残してまとめて伝える', () => {
      expect(keepOmitted(previous, valid)).toEqual(previous);
      expect(keptNotice(previous, valid)).toBe(
        'ui.photo（bottom）と ui.photoCaption（#春フェス）は書かれていなかったので、前の値を残しました。撮影ボタンを消すときは ui.photo に "none" を書いてください。写真の文字を消すときは ui.photoCaption に "" を書いてください。',
      );
    });

    it('撮影ボタンを出さない書き出しでは引き継がない', () => {
      const none = withUi({ photo: 'none' }) as Ar360Config;
      expect(keepOmitted(previous, none)).toEqual(none);
      expect(keptNotice(previous, none)).toBe('');
      expect(parseAr360Config(keepOmitted(previous, none)).ok).toBe(true);
    });

    it('書いてあればその値にする（空なら消える）', () => {
      for (const photoCaption of ['', 'みんなの写真']) {
        const next = withUi({ photo: 'bottom', photoCaption }) as Ar360Config;
        expect(keepOmitted(previous, next)).toEqual(next);
        expect(keptNotice(previous, next)).toBe('');
      }
    });

    it('前の文字が空なら、引き継いでも伝えない', () => {
      const empty = withUi({ photo: 'bottom', photoCaption: '' }) as Ar360Config;
      const next = withUi({ photo: 'bottom' }) as Ar360Config;
      expect(keptNotice(empty, next)).toBe('');
    });
  });
});

describe('写真の枠（photo-frame.md）', () => {
  const withUi = (ui: object) => ({ ...valid, ui: { ...valid.ui, ...ui } });

  it.each([
    'none',
    'white',
    'instant',
    'color',
    'confetti',
    'gold',
    'sakura',
    'snow',
    'hearts',
    'stars',
    'maple',
    'halloween',
    'seigaiha',
    'balloons',
  ])('%s を受け付ける', (photoFrame) => {
    const config = withUi({ photo: 'bottom', photoFrame });
    expect(parseAr360Config(config)).toEqual({ ok: true, config });
  });

  it('決めた 14 種類のほかは断る', () => {
    const result = parseAr360Config(withUi({ photo: 'bottom', photoFrame: 'heart' }));
    expect(result.ok ? [] : result.errors).toEqual([expect.stringMatching(/^ui\.photoFrame: /)]);
  });

  it('撮影ボタンを出さない設定に残っていても断らない（R4）', () => {
    expect(parseAr360Config(withUi({ photo: 'none', photoFrame: 'gold' })).ok).toBe(true);
    expect(parseAr360Config(withUi({ photoFrame: 'gold' })).ok).toBe(true);
  });

  describe('書き忘れの引き継ぎ（R5）', () => {
    const previous = withUi({ photo: 'bottom', photoFrame: 'gold' }) as Ar360Config;

    it('枠だけ省いたら、前の枠を残して消し方を伝える', () => {
      const next = withUi({ photo: 'top' }) as Ar360Config;
      expect(keepOmitted(previous, next).ui).toEqual({ ...next.ui, photoFrame: 'gold' });
      expect(keptNotice(previous, next)).toBe(
        'ui.photoFrame（gold）は書かれていなかったので、前の値を残しました。写真の枠を消すときは ui.photoFrame に "none" を書いてください。',
      );
    });

    it('撮影ボタンも省いたら、どちらも残す', () => {
      expect(keepOmitted(previous, valid)).toEqual(previous);
    });

    it('撮影ボタンを出さない書き出しでは引き継がない', () => {
      const none = withUi({ photo: 'none' }) as Ar360Config;
      expect(keepOmitted(previous, none)).toEqual(none);
      expect(keptNotice(previous, none)).toBe('');
    });

    it('書いてあればその値にする', () => {
      for (const photoFrame of ['none', 'white']) {
        const next = withUi({ photo: 'bottom', photoFrame }) as Ar360Config;
        expect(keepOmitted(previous, next)).toEqual(next);
        expect(keptNotice(previous, next)).toBe('');
      }
    });

    it('文字と枠の両方を省いたら、どちらも残してまとめて伝える', () => {
      const both = withUi({ photo: 'top', photoCaption: 'あ', photoFrame: 'gold' }) as Ar360Config;
      const next = withUi({ photo: 'top' }) as Ar360Config;
      expect(keepOmitted(both, next)).toEqual(both);
      expect(keptNotice(both, next)).toBe(
        'ui.photoCaption（あ）と ui.photoFrame（gold）は書かれていなかったので、前の値を残しました。写真の文字を消すときは ui.photoCaption に "" を書いてください。写真の枠を消すときは ui.photoFrame に "none" を書いてください。',
      );
    });

    it('前が「なし」なら、引き継いでも伝えない', () => {
      const none = withUi({ photo: 'bottom', photoFrame: 'none' }) as Ar360Config;
      expect(keptNotice(none, withUi({ photo: 'bottom' }) as Ar360Config)).toBe('');
    });
  });
});

describe('写真の日付（photo-date.md）', () => {
  const withUi = (ui: object) => ({ ...valid, ui: { ...valid.ui, ...ui } });

  it.each([
    ['下', { photo: 'bottom', photoDate: true }],
    ['下で false', { photo: 'bottom', photoDate: false }],
    ['出さない（R5）', { photo: 'none', photoDate: true }],
    ['設定に無い（R5）', { photoDate: true }],
  ])('撮影ボタンが %s でも受け付ける', (_name, ui) => {
    const config = withUi(ui);
    expect(parseAr360Config(config)).toEqual({ ok: true, config });
  });

  it('true / false のほかは断る', () => {
    const result = parseAr360Config(withUi({ photo: 'bottom', photoDate: 'yes' }));
    expect(result.ok ? [] : result.errors).toEqual(['ui.photoDate: boolean にしてください']);
  });

  describe('書き忘れの引き継ぎ（R6）', () => {
    const previous = withUi({ photo: 'bottom', photoDate: true }) as Ar360Config;

    it('日付だけ省いたら、前の ON を残してやめ方を伝える', () => {
      const next = withUi({ photo: 'top' }) as Ar360Config;
      expect(keepOmitted(previous, next).ui).toEqual({ ...next.ui, photoDate: true });
      expect(keptNotice(previous, next)).toBe(
        'ui.photoDate（true）は書かれていなかったので、前の値を残しました。写真に日付を入れるのをやめるときは ui.photoDate に false を書いてください。',
      );
    });

    it('撮影ボタンも省いたら、どちらも残す', () => {
      expect(keepOmitted(previous, valid)).toEqual(previous);
      expect(keptNotice(previous, valid)).toBe(
        'ui.photo（bottom）と ui.photoDate（true）は書かれていなかったので、前の値を残しました。撮影ボタンを消すときは ui.photo に "none" を書いてください。写真に日付を入れるのをやめるときは ui.photoDate に false を書いてください。',
      );
    });

    it('撮影ボタンを出さない書き出しでは引き継がない', () => {
      const none = withUi({ photo: 'none' }) as Ar360Config;
      expect(keepOmitted(previous, none)).toEqual(none);
      expect(keptNotice(previous, none)).toBe('');
    });

    it('書いてあればその値にする', () => {
      for (const photoDate of [true, false]) {
        const next = withUi({ photo: 'bottom', photoDate }) as Ar360Config;
        expect(keepOmitted(previous, next)).toEqual(next);
        expect(keptNotice(previous, next)).toBe('');
      }
    });

    it('前が false なら、引き継いでも伝えない', () => {
      const off = withUi({ photo: 'bottom', photoDate: false }) as Ar360Config;
      expect(keptNotice(off, withUi({ photo: 'bottom' }) as Ar360Config)).toBe('');
    });
  });
});

describe('写真の QR コード（photo-qr.md）', () => {
  const withUi = (ui: object) => ({ ...valid, ui: { ...valid.ui, ...ui } });

  it.each([
    ['下', { photo: 'bottom', photoQr: true }],
    ['下で false', { photo: 'bottom', photoQr: false }],
    ['出さない（R6）', { photo: 'none', photoQr: true }],
    ['設定に無い（R6）', { photoQr: true }],
  ])('撮影ボタンが %s でも受け付ける', (_name, ui) => {
    const config = withUi(ui);
    expect(parseAr360Config(config)).toEqual({ ok: true, config });
  });

  it('true / false のほかは断る', () => {
    const result = parseAr360Config(withUi({ photo: 'bottom', photoQr: 'yes' }));
    expect(result.ok ? [] : result.errors).toEqual(['ui.photoQr: boolean にしてください']);
  });

  describe('書き忘れの引き継ぎ（R7）', () => {
    const previous = withUi({ photo: 'bottom', photoQr: true }) as Ar360Config;

    it('QR コードだけ省いたら、前の ON を残してやめ方を伝える', () => {
      const next = withUi({ photo: 'top' }) as Ar360Config;
      expect(keepOmitted(previous, next).ui).toEqual({ ...next.ui, photoQr: true });
      expect(keptNotice(previous, next)).toBe(
        'ui.photoQr（true）は書かれていなかったので、前の値を残しました。写真に QR コードを入れるのをやめるときは ui.photoQr に false を書いてください。',
      );
    });

    it('撮影ボタンも省いたら、どちらも残す', () => {
      expect(keepOmitted(previous, valid)).toEqual(previous);
      expect(keptNotice(previous, valid)).toBe(
        'ui.photo（bottom）と ui.photoQr（true）は書かれていなかったので、前の値を残しました。撮影ボタンを消すときは ui.photo に "none" を書いてください。写真に QR コードを入れるのをやめるときは ui.photoQr に false を書いてください。',
      );
    });

    it('撮影ボタンを出さない書き出しでは引き継がない', () => {
      const none = withUi({ photo: 'none' }) as Ar360Config;
      expect(keepOmitted(previous, none)).toEqual(none);
      expect(keptNotice(previous, none)).toBe('');
    });

    it('書いてあればその値にする', () => {
      for (const photoQr of [true, false]) {
        const next = withUi({ photo: 'bottom', photoQr }) as Ar360Config;
        expect(keepOmitted(previous, next)).toEqual(next);
        expect(keptNotice(previous, next)).toBe('');
      }
    });

    it('前が false なら、引き継いでも伝えない', () => {
      const off = withUi({ photo: 'bottom', photoQr: false }) as Ar360Config;
      expect(keptNotice(off, withUi({ photo: 'bottom' }) as Ar360Config)).toBe('');
    });
  });
});

describe('LP のよくある質問（lp-faq.md の R1）', () => {
  const pair = (question = '質問', answer = '答え') => ({ question, answer });
  const withFaq = (questions: unknown) => ({
    ...valid,
    lp: {
      ...valid.lp,
      blocks: [
        { type: 'button', text: '始める' },
        { type: 'faq', questions },
      ],
    },
  });

  it('1〜6 組、質問 1〜60 文字・答え 1〜200 文字（改行も）を通す', () => {
    for (const questions of [
      [pair()],
      Array.from({ length: 6 }, () => pair('あ'.repeat(60), 'い'.repeat(200))),
      [pair('質問', '一行目\n二行目')],
    ]) {
      const config = withFaq(questions);
      expect(parseAr360Config(config)).toEqual({ ok: true, config });
    }
  });

  it.each([
    [[], 'questions: 1 個以上にしてください'],
    [Array.from({ length: 7 }, () => pair()), 'questions: 6 個以下にしてください'],
    [[pair('')], 'questions.0.question: 1 文字以上にしてください'],
    [[pair('あ'.repeat(61))], 'questions.0.question: 60 文字以下にしてください'],
    [[pair(), pair('質問', '')], 'questions.1.answer: 1 文字以上にしてください'],
    [[pair('質問', 'あ'.repeat(201))], 'questions.0.answer: 200 文字以下にしてください'],
    [undefined, 'questions: 必須です'],
    [[{ ...pair(), url: 'x' }], "questions.0: Unrecognized key(s) in object: 'url'"],
  ])('%j は断る', (questions, error) => {
    expect(parseAr360Config(withFaq(questions))).toEqual({
      ok: false,
      errors: [`lp.blocks.1.${error}`],
    });
  });
});

describe('LP の開催概要（lp-overview.md の R1）', () => {
  const row = (label = '期間', value = '3 月 20 日から') => ({ label, value });
  const withOverview = (rows: unknown) => ({
    ...valid,
    lp: {
      ...valid.lp,
      blocks: [
        { type: 'button', text: '始める' },
        { type: 'overview', rows },
      ],
    },
  });

  it('1〜8 行、項目 1〜12 文字・内容 1〜100 文字（改行も）を通す', () => {
    for (const rows of [
      [row()],
      Array.from({ length: 8 }, () => row('あ'.repeat(12), 'い'.repeat(100))),
      [row('場所', '1 階\n中央広場')],
    ]) {
      const config = withOverview(rows);
      expect(parseAr360Config(config)).toEqual({ ok: true, config });
    }
  });

  it.each([
    [[], 'rows: 1 個以上にしてください'],
    [Array.from({ length: 9 }, () => row()), 'rows: 8 個以下にしてください'],
    [[row('')], 'rows.0.label: 1 文字以上にしてください'],
    [[row('あ'.repeat(13))], 'rows.0.label: 12 文字以下にしてください'],
    [[row(), row('場所', '')], 'rows.1.value: 1 文字以上にしてください'],
    [[row('場所', 'あ'.repeat(101))], 'rows.0.value: 100 文字以下にしてください'],
    [undefined, 'rows: 必須です'],
    [[{ ...row(), url: 'x' }], "rows.0: Unrecognized key(s) in object: 'url'"],
  ])('%j は断る', (rows, error) => {
    expect(parseAr360Config(withOverview(rows))).toEqual({
      ok: false,
      errors: [`lp.blocks.1.${error}`],
    });
  });
});

describe('LP の流れ（lp-steps.md の R1）', () => {
  const step = (title = '体験する', detail = '') => ({ title, detail });
  const withSteps = (steps: unknown) => ({
    ...valid,
    lp: {
      ...valid.lp,
      blocks: [
        { type: 'button', text: '始める' },
        { type: 'steps', steps },
      ],
    },
  });

  it('2〜6 個、見出し 1〜20 文字・説明 0〜100 文字（改行も）を通す', () => {
    for (const steps of [
      [step(), step('見せる', '1 階\n受付')],
      Array.from({ length: 6 }, () => step('あ'.repeat(20), 'い'.repeat(100))),
    ]) {
      const config = withSteps(steps);
      expect(parseAr360Config(config)).toEqual({ ok: true, config });
    }
  });

  it('手順に、用意した絵を付けられる（lp-step-icons.md の R1）', () => {
    for (const icon of [...STEP_ICONS, 'none']) {
      const config = withSteps([{ ...step(), icon }, step()]);
      expect(parseAr360Config(config)).toEqual({ ok: true, config });
    }
  });

  it.each(['rocket', ''])('用意していない絵（%j）は断る', (icon) => {
    const result = parseAr360Config(withSteps([step(), { ...step(), icon }]));
    expect(result.ok ? [] : result.errors).toEqual([
      expect.stringMatching(/^lp\.blocks\.1\.steps\.1\.icon: /),
    ]);
  });

  it.each([
    [[step()], 'steps: 2 個以上にしてください'],
    [Array.from({ length: 7 }, () => step()), 'steps: 6 個以下にしてください'],
    [[step(''), step()], 'steps.0.title: 1 文字以上にしてください'],
    [[step(), step('あ'.repeat(21))], 'steps.1.title: 20 文字以下にしてください'],
    [[step('見せる', 'あ'.repeat(101)), step()], 'steps.0.detail: 100 文字以下にしてください'],
    [[{ title: '見せる' }, step()], 'steps.0.detail: 必須です'],
    [undefined, 'steps: 必須です'],
    [[{ ...step(), url: 'x' }, step()], "steps.0: Unrecognized key(s) in object: 'url'"],
  ])('%j は断る', (steps, error) => {
    expect(parseAr360Config(withSteps(steps))).toEqual({
      ok: false,
      errors: [`lp.blocks.1.${error}`],
    });
  });
});

describe('LP の写真の並び（lp-photos.md の R1）', () => {
  const photo = (file = 'image-1.jpg', caption = '') => ({ file, caption });
  const withPhotos = (photos: unknown) => ({
    ...valid,
    lp: {
      ...valid.lp,
      blocks: [
        { type: 'button', text: '始める' },
        { type: 'photos', photos },
      ],
    },
  });

  it('2〜8 枚、説明 0〜40 文字を通す。同じ写真を 2 回置ける', () => {
    for (const photos of [
      [photo(), photo()],
      Array.from({ length: 8 }, (_, i) => photo(`image-${i + 1}.png`, 'あ'.repeat(40))),
    ]) {
      const config = withPhotos(photos);
      expect(parseAr360Config(config)).toEqual({ ok: true, config });
    }
  });

  it.each([
    [[photo()], 'photos: 2 個以上にしてください'],
    [Array.from({ length: 9 }, () => photo()), 'photos: 8 個以下にしてください'],
    [
      [photo(), photo('image-1.jpg', 'あ'.repeat(41))],
      'photos.1.caption: 40 文字以下にしてください',
    ],
    [[{ file: 'image-1.jpg' }, photo()], 'photos.0.caption: 必須です'],
    [undefined, 'photos: 必須です'],
    [[{ ...photo(), url: 'x' }, photo()], "photos.0: Unrecognized key(s) in object: 'url'"],
  ])('%j は断る', (photos, error) => {
    expect(parseAr360Config(withPhotos(photos))).toEqual({
      ok: false,
      errors: [`lp.blocks.1.${error}`],
    });
  });

  it('アップロードした画像の名前でないもの（パス・URL）は断る', () => {
    for (const file of ['../a.jpg', 'https://example.com/a.jpg', 'image-1.gif']) {
      expect(parseAr360Config(withPhotos([photo(file), photo()]))).toMatchObject({ ok: false });
    }
  });
});
