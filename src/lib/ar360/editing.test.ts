import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import { type Ar360Config, parseAr360Config } from './config';
import {
  addBlock,
  addObject,
  canDuplicateBlock,
  draftErrors,
  duplicateBlock,
  duplicateObject,
  errorsFor,
  MAX_BLOCKS,
  MAX_OBJECTS,
  moveBlock,
  moveObject,
  newBlock,
  normalizeAngle,
  nudgeObject,
  objectPosition,
  placeObjectAt,
  previewConfig,
  removeBlock,
  removeObject,
  reorderObject,
  sameConfig,
  setBlockItems,
  setBlockText,
  setLayoutType,
  switchBackground,
  switchLpBackground,
  toManual,
  transformObject,
} from './editing';
import { placeObjects } from './layout';

const config: Ar360Config = {
  title: '夜の森',
  description: '',
  background: { type: 'image', file: 'image-1.jpg' },
  objects: [
    { shape: 'box', color: '#FF0000', label: 'A' },
    { shape: 'cone', color: '#00FF00', label: 'B', height: 1, scale: 2 },
    { shape: 'sphere', color: '#0000FF', label: '' },
    { shape: 'torus', color: '#FFFFFF', label: '' },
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
      { type: 'heading', text: '見出し', size: 'large' },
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

const uploads = [{ file: 'image-1.jpg', width: 4096, height: 2048, bytes: 3_000_000 }];

describe('toManual', () => {
  it('いま見えている位置のまま「個別に指定」にする（大きさ・高さは残す）', () => {
    const manual = toManual(config);
    expect(manual.layout).toEqual({ type: 'manual' });
    const before = placeObjects(config.objects, config.layout);
    expect(placeObjects(manual.objects, manual.layout)).toEqual(before);
    expect(manual.objects[1]).toEqual({
      shape: 'cone',
      color: '#00FF00',
      label: 'B',
      height: 1,
      scale: 2,
      azimuth: 90,
      distance: 6,
    });
    expect(manual.objects[0]).toEqual({
      shape: 'box',
      color: '#FF0000',
      label: 'A',
      height: 0,
      azimuth: 0,
      distance: 6,
    });
  });

  it('「らせん」は、昇った高さのまま「個別に指定」にする', () => {
    const objects = config.objects.map(({ height: _, ...rest }) => rest);
    const spiral: Ar360Config = { ...config, objects, layout: { type: 'spiral', distance: 6 } };
    const manual = toManual(spiral);
    expect(manual.objects.map((o) => [o.azimuth, o.distance, o.height])).toEqual([
      [0, 6, -0.5],
      [90, 6, 0.17],
      [180, 6, 0.83],
      [270, 6, 1.5],
    ]);
    expect(parseAr360Config(manual).ok).toBe(true);
  });

  it('すでに「個別に指定」ならそのまま', () => {
    const manual = toManual(config);
    expect(toManual(manual)).toBe(manual);
  });

  it('「ばらばら」の距離が 1〜20 m を外れていたら、その範囲へ詰める', () => {
    for (const distance of [1, 20]) {
      const scatter = { ...config, layout: { type: 'scatter', distance, seed: 7 } } as Ar360Config;
      const placed = placeObjects(scatter.objects, scatter.layout).map((p) => p.distance);
      const manual = toManual(scatter);
      expect(manual.objects.map((o) => o.distance)).toEqual(
        placed.map((d) => Math.min(20, Math.max(1, d))),
      );
      // 範囲を外れる物が実際にある（詰めることを確かめられる入力になっている）
      expect(placed.some((d) => d < 1 || d > 20)).toBe(true);
      expect(parseAr360Config(manual).ok).toBe(true);
    }
  });

  it('距離・広がりの欄が空のときは、既定の距離（5 m）・広がり（120 度）で置く', () => {
    const empty = Number.NaN;
    const of = (layout: Ar360Config['layout']) =>
      toManual({ ...config, layout }).objects.map((o) => [o.azimuth, o.distance]);
    expect(of({ type: 'ring', distance: empty })).toEqual([
      [0, 5],
      [90, 5],
      [180, 5],
      [270, 5],
    ]);
    expect(of({ type: 'arc', distance: 3, width: empty })).toEqual([
      [300, 3],
      [340, 3],
      [20, 3],
      [60, 3],
    ]);
  });

  it('方角は 0.1 度に丸め、360 にはしない', () => {
    const odd = toManual({ ...config, layout: { type: 'arc', distance: 5, width: 359.99 } });
    for (const o of odd.objects) {
      expect(o.azimuth).toBeGreaterThanOrEqual(0);
      expect(o.azimuth).toBeLessThan(360);
      expect(Math.round((o.azimuth as number) * 10)).toBe((o.azimuth as number) * 10);
    }
  });
});

describe('moveObject', () => {
  it('型の並べ方なら「個別に指定」に切り替えてから、そのオブジェクトだけを動かす', () => {
    const moved = moveObject(config, 1, 120.5, 2.5);
    expect(moved.layout).toEqual({ type: 'manual' });
    expect(moved.objects[1]).toMatchObject({ azimuth: 120.5, height: 2.5, distance: 6 });
    expect(moved.objects[0]).toMatchObject({ azimuth: 0, height: 0, distance: 6 });
    expect(moved.objects[2]).toMatchObject({ azimuth: 180 });
    expect(config.layout.type).toBe('ring');
  });
});

describe('setLayoutType', () => {
  it('「個別に指定」へは見えている位置のまま', () => {
    expect(setLayoutType(config, 'manual')).toEqual(toManual(config));
  });

  it('型へ戻すと方角・距離・高さの上書きを消し、距離は前の型か最初のオブジェクトの距離、型ごとの既定を入れる', () => {
    const manual = moveObject(config, 0, 10, 1);
    expect(setLayoutType(manual, 'arc').layout).toEqual({ type: 'arc', distance: 6, width: 120 });
    expect(setLayoutType(manual, 'arc').objects[0]).toEqual({
      shape: 'box',
      color: '#FF0000',
      label: 'A',
    });
    expect(setLayoutType(config, 'front').layout).toEqual({ type: 'front', distance: 6 });
    expect(setLayoutType(config, 'scatter').layout).toEqual({
      type: 'scatter',
      distance: 6,
      seed: 1,
    });
    expect(setLayoutType(config, 'spiral').layout).toEqual({ type: 'spiral', distance: 6 });
    expect(setLayoutType(config, 'ring').layout).toEqual({ type: 'ring', distance: 6 });
    const noDistance = {
      ...toManual(config),
      objects: [{ shape: 'box', color: '#FFFFFF', label: '', azimuth: 0, distance: 3 }],
    } as Ar360Config;
    expect(setLayoutType(noDistance, 'ring').layout).toEqual({ type: 'ring', distance: 3 });
    // 距離の書かれていない（誤りのある）設定からは既定の 5 m
    const missing = { ...noDistance, objects: [{ shape: 'box', color: '#FFFFFF', label: '' }] };
    expect(setLayoutType(missing as Ar360Config, 'front').layout).toEqual({
      type: 'front',
      distance: 5,
    });
  });
});

describe('setLayoutType（らせん）', () => {
  it('高さの上書きを消して昇る形に並べる（大きさは残す）。「個別に指定」を通っても平らにならない', () => {
    for (const from of [config, toManual(config)]) {
      const spiral = setLayoutType(from, 'spiral');
      expect(spiral.objects.map((o) => o.height)).toEqual([
        undefined,
        undefined,
        undefined,
        undefined,
      ]);
      expect(spiral.objects[1]).toEqual({ shape: 'cone', color: '#00FF00', label: 'B', scale: 2 });
      expect(placeObjects(spiral.objects, spiral.layout).map((p) => p.height)).toEqual([
        -0.5, 0.17, 0.83, 1.5,
      ]);
    }
  });

  it('「らせん」で 1 つ動かした後に「ぐるり一周」へ戻すと、らせんの高さを残さず同じ高さに並ぶ', () => {
    const moved = moveObject(setLayoutType(config, 'spiral'), 0, 10, 1);
    const ring = setLayoutType(moved, 'ring');
    expect(placeObjects(ring.objects, ring.layout).map((p) => p.height)).toEqual([0, 0, 0, 0]);
  });

  it('「個別に指定」・「らせん」のほかの型どうしでは、高さの上書きを残す', () => {
    expect(setLayoutType(config, 'scatter').objects[1]?.height).toBe(1);
  });
});

describe('addObject / removeObject', () => {
  it('型の並べ方なら見えている位置のまま「個別に指定」にして、正面（方角 0・高さ 0）に足す。置いてある物は動かない', () => {
    const added = addObject(config);
    expect(added.layout).toEqual({ type: 'manual' });
    expect(added.objects).toHaveLength(5);
    expect(added.objects.slice(0, 4)).toEqual(toManual(config).objects);
    expect(added.objects[4]).toEqual({
      shape: 'sphere',
      color: '#F2A541',
      label: '',
      azimuth: 0,
      distance: 6,
      height: 0,
    });
  });

  it('距離は選んでいる物と同じ。選んでいない・選んだ番号が無ければ 1 つ目、それも無ければ 5 m', () => {
    const manual = {
      ...toManual(config),
      objects: toManual(config).objects.map((o, i) => ({ ...o, distance: i + 2 })),
    };
    expect(addObject(manual, 2).objects[4]?.distance).toBe(4);
    expect(addObject(manual, null).objects[4]?.distance).toBe(2);
    expect(addObject(manual, 9).objects[4]?.distance).toBe(2);
    expect(addObject(manual).objects[4]?.distance).toBe(2);
    const empty = { ...manual, objects: [] } as Ar360Config;
    expect(addObject(empty).objects[0]?.distance).toBe(5);
    const noDistance = {
      ...manual,
      objects: [{ shape: 'box', color: '#FFFFFF', label: '' }],
    } as Ar360Config;
    expect(addObject(noDistance).objects[1]?.distance).toBe(5);
  });

  it('上限の 12 個・下限の 1 個を超えない', () => {
    expect(MAX_OBJECTS).toBe(12);
    const full = { ...config, objects: Array(12).fill(config.objects[0]) } as Ar360Config;
    expect(addObject(full)).toBe(full);
    const one = { ...config, objects: [config.objects[0]] } as Ar360Config;
    expect(removeObject(one, 0)).toBe(one);
    expect(removeObject(config, 1).objects.map((o) => o.label)).toEqual(['A', '', '']);
  });
});

describe('LP の部品', () => {
  it('新しい部品の中身', () => {
    expect(newBlock('heading', uploads)).toEqual({
      type: 'heading',
      text: '見出し',
      size: 'medium',
    });
    expect(newBlock('text', uploads)).toEqual({ type: 'text', text: '文' });
    expect(newBlock('list', uploads)).toEqual({ type: 'list', items: ['項目'] });
    expect(newBlock('howTo', uploads)).toEqual({ type: 'howTo' });
    expect(newBlock('spacer', uploads)).toEqual({ type: 'spacer', size: 'medium' });
    // 注意書きは文と同じく仮の文言で足す（決定 190）
    expect(newBlock('note', uploads)).toEqual({ type: 'note', text: '注意書き' });
    // 区切り線は項目を持たない（決定 207）
    expect(newBlock('divider', uploads)).toEqual({ type: 'divider' });
    expect(newBlock('share', uploads)).toEqual({ type: 'share', text: '友だちに教える' });
    expect(newBlock('faq', uploads)).toEqual({
      type: 'faq',
      questions: [
        {
          question: 'アプリは必要ですか？',
          answer: 'いいえ。スマホのブラウザでそのまま体験できます',
        },
      ],
    });
    expect(newBlock('overview', uploads)).toEqual({
      type: 'overview',
      rows: [{ label: '項目', value: '内容' }],
    });
    expect(newBlock('steps', uploads)).toEqual({
      type: 'steps',
      steps: [
        { title: '手順', detail: '' },
        { title: '手順', detail: '' },
      ],
    });
    const small = [...uploads, { file: 'image-2.png', width: 512, height: 512, bytes: 1000 }];
    // 写真の並びは、使える画像の最新の 2 枚で作る。1 枚しか無ければ同じ画像を 2 回置く
    const photo = (file: string) => ({ file, caption: '' });
    const wide = [{ file: 'image-9.jpg', width: 8192, height: 4096, bytes: 1000 }];
    expect(newBlock('photos', wide)).toBeNull();
    expect(newBlock('photos', [...uploads, ...wide])).toEqual({
      type: 'photos',
      photos: [photo('image-1.jpg'), photo('image-1.jpg')],
    });
    const more = ['image-3.jpg', 'image-4.jpg'].map((file) => ({
      file,
      width: 512,
      height: 512,
      bytes: 1000,
    }));
    expect(newBlock('photos', [...small, ...more])).toEqual({
      type: 'photos',
      photos: [photo('image-3.jpg'), photo('image-4.jpg')],
    });
    // 画像とロゴは、LP の上限に収まる最新のアップロードで作る（無ければ作れない）
    expect(newBlock('image', small)).toEqual({
      type: 'image',
      file: 'image-2.png',
      width: 'medium',
      rounded: false,
      alt: '',
    });
    expect(newBlock('logo', small)).toEqual({ type: 'logo', file: 'image-2.png', alt: '' });
    // 360 度背景の大きな画像（LP の上限を超える）しか無ければ作れない
    const big = [{ file: 'image-1.jpg', width: 8192, height: 4096, bytes: 9_000_000 }];
    expect(newBlock('image', big)).toBeNull();
    expect(newBlock('image', [...small, ...big])).toMatchObject({ file: 'image-2.png' });
    expect(newBlock('logo', [])).toBeNull();
  });

  it('足す部品は開始ボタンの前に入る。上限の 12 個は超えない', () => {
    const added = addBlock(config, { type: 'text', text: '足した' });
    expect(added.lp.blocks.map((b) => b.type)).toEqual(['heading', 'text', 'text', 'button']);
    expect(added.lp.blocks[2]).toEqual({ type: 'text', text: '足した' });
    expect(MAX_BLOCKS).toBe(12);
    const full = {
      ...config,
      lp: { ...config.lp, blocks: Array(12).fill({ type: 'howTo' }) },
    } as Ar360Config;
    expect(addBlock(full, { type: 'howTo' })).toBe(full);
    const noButton = {
      ...config,
      lp: { ...config.lp, blocks: [{ type: 'howTo' }] },
    } as Ar360Config;
    expect(addBlock(noButton, { type: 'text', text: 'x' }).lp.blocks).toEqual([
      { type: 'howTo' },
      { type: 'text', text: 'x' },
    ]);
  });

  it('並べ替えと削除（範囲外は何もしない、開始ボタンは消さない、最後の 1 つは消さない）', () => {
    expect(moveBlock(config, 0, 1).lp.blocks.map((b) => b.type)).toEqual([
      'text',
      'heading',
      'button',
    ]);
    expect(moveBlock(config, 2, 0).lp.blocks.map((b) => b.type)).toEqual([
      'button',
      'heading',
      'text',
    ]);
    expect(moveBlock(config, 0, -1)).toBe(config);
    expect(moveBlock(config, 2, 3)).toBe(config);
    expect(removeBlock(config, 1).lp.blocks.map((b) => b.type)).toEqual(['heading', 'button']);
    expect(removeBlock(config, 2)).toBe(config);
    const only = { ...config, lp: { ...config.lp, blocks: [{ type: 'howTo' }] } } as Ar360Config;
    expect(removeBlock(only, 0)).toBe(only);
  });
});

const itMedia = [{ file: 'video-1.mp4', kind: 'video' as const, bytes: 10, seconds: 5 }];

describe('draftErrors / errorsFor', () => {
  it('設定の誤りと画像の誤りを合わせて返す', () => {
    expect(draftErrors(config, uploads, [])).toEqual([]);
    const bad = {
      ...config,
      title: '',
      lp: { ...config.lp, blocks: [{ type: 'logo', file: 'image-9.png', alt: '' }] },
    } as Ar360Config;
    expect(draftErrors(bad, uploads, [])).toEqual(['title: 1 文字以上にしてください']);
    const missing = {
      ...config,
      background: { type: 'image', file: 'image-9.png' },
    } as Ar360Config;
    expect(draftErrors(missing, uploads, [])).toEqual([
      '背景の画像 image-9.png はアップロードされていません',
    ]);
  });

  it('画像トラッキング: 設定の誤りと LP・部品の素材の誤りを返す', () => {
    expect(draftErrors(itConfig, [], itMedia)).toEqual([]);
    const bad = {
      ...itConfig,
      title: '',
      lp: {
        ...itConfig.lp,
        blocks: [...itConfig.lp.blocks, { type: 'logo', file: 'image-9.png', alt: '' }],
      },
    } as typeof itConfig;
    expect(draftErrors(bad, [], itMedia)).toEqual(['title: 1 文字以上にしてください']);
    const missing = {
      ...itConfig,
      lp: {
        ...itConfig.lp,
        blocks: [...itConfig.lp.blocks, { type: 'logo', file: 'image-2.png', alt: 'ロゴ' }],
      },
    } as typeof itConfig;
    expect(draftErrors(missing, [], itMedia)).toEqual([
      '部品・LP の画像 image-2.png はアップロードされていません',
    ]);
  });

  it('画像トラッキング: 部品の画像・動画・声がアップロードされていなければ返す（3D の編集で差し替えたとき）', () => {
    const config = {
      ...itConfig,
      parts: [
        ...itConfig.parts,
        {
          type: 'image',
          file: 'image-3.png',
          x: 0,
          y: 0,
          z: 0,
          size: 0.5,
          tilt: 90,
          appear: 'fade',
        },
      ],
    } as typeof itConfig;
    expect(draftErrors(config, [], [])).toEqual([
      '部品・LP の画像 image-3.png はアップロードされていません',
      '動画 video-1.mp4 はアップロードされていません',
    ]);
    // かざす画像はこの画面では変えないので確かめない
    const image = { file: 'image-3.png', width: 10, height: 10, bytes: 10 };
    expect(draftErrors(config, [image], itMedia)).toEqual([]);
  });

  it('項目の誤りだけを、その項目の名前（とその下）で引く', () => {
    const errors = [
      'title: 1 文字以上にしてください',
      'lp.blocks.0.text: 40 文字以下にしてください',
      'lp.blocks: 開始ボタン（type "button"）はちょうど 1 つ置いてください',
      'lp.blocks.10.text: x',
    ];
    expect(errorsFor(errors, 'lp.blocks.0')).toEqual(['40 文字以下にしてください']);
    expect(errorsFor(errors, 'lp.blocks.1')).toEqual([]);
    expect(errorsFor(errors, 'lp.blocks')).toEqual([
      '40 文字以下にしてください',
      '開始ボタン（type "button"）はちょうど 1 つ置いてください',
      'x',
    ]);
    expect(errorsFor(errors, 'title')).toEqual(['1 文字以上にしてください']);
    expect(errorsFor(errors, 'tit')).toEqual([]);
    // exact ならその項目そのものの誤りだけ
    expect(errorsFor(errors, 'lp.blocks', true)).toEqual([
      '開始ボタン（type "button"）はちょうど 1 つ置いてください',
    ]);
    expect(errorsFor(errors, 'title', true)).toEqual(['1 文字以上にしてください']);
  });
});

describe('switchBackground', () => {
  it('同じ種類ならそのまま', () => {
    expect(switchBackground(config, 'image', uploads, null)).toBe(config);
  });

  it('用意した景色へは、前の設定が景色ならそれ、そうでなければ既定の「雲の上」', () => {
    const standard = { type: 'scene', scene: 'above-clouds' };
    expect(switchBackground(config, 'scene', uploads, null)?.background).toEqual(standard);
    const mine = { type: 'scene' as const, scene: 'candy-land' as const };
    expect(switchBackground(config, 'scene', uploads, mine)?.background).toBe(mine);
    expect(switchBackground(config, 'scene', uploads, config.background)?.background).toEqual(
      standard,
    );
  });

  it('画像へは、前の設定が画像ならそれ、そうでなければ最新のアップロード（無ければ null）', () => {
    const beach = { type: 'scene' as const, scene: 'beach-day' as const };
    const sky = { ...config, background: beach };
    const two = [...uploads, { file: 'image-2.png', width: 8192, height: 4096, bytes: 1 }];
    expect(switchBackground(sky, 'image', two, null)?.background).toEqual({
      type: 'image',
      file: 'image-2.png',
    });
    expect(switchBackground(sky, 'image', two, config.background)?.background).toBe(
      config.background,
    );
    expect(switchBackground(sky, 'image', two, beach)?.background).toEqual({
      type: 'image',
      file: 'image-2.png',
    });
    expect(switchBackground(sky, 'image', [], null)).toBeNull();
    const three = [...two, { file: 'image-3.jpg', width: 4096, height: 2048, bytes: 1 }];
    expect(switchBackground(sky, 'image', three, null)?.background).toEqual({
      type: 'image',
      file: 'image-3.jpg',
    });
  });
});

describe('switchLpBackground', () => {
  it('種類ごとの既定。同じ種類ならそのまま', () => {
    expect(switchLpBackground(config, 'solid', uploads)).toBe(config);
    expect(switchLpBackground(config, 'gradient', uploads)?.lp.background).toEqual({
      type: 'gradient',
      from: '#14213D',
      to: '#3A506B',
    });
    expect(switchLpBackground(config, 'blurredPanorama', uploads)?.lp.background).toEqual({
      type: 'blurredPanorama',
    });
    const blurred = switchLpBackground(config, 'blurredPanorama', uploads) as Ar360Config;
    expect(switchLpBackground(blurred, 'solid', uploads)?.lp).toEqual(config.lp);
  });

  it('画像は LP の上限に収まる最新のアップロード（無ければ null）', () => {
    const small = [
      { file: 'image-2.png', width: 512, height: 512, bytes: 1000 },
      { file: 'image-3.jpg', width: 8192, height: 4096, bytes: 9_000_000 },
    ];
    expect(switchLpBackground(config, 'image', small)?.lp.background).toEqual({
      type: 'image',
      file: 'image-2.png',
      dim: 0.3,
    });
    expect(switchLpBackground(config, 'image', [small[1] as never])).toBeNull();
  });
});

describe('previewConfig', () => {
  const ambient = (colors: string[]) => ({
    ...config,
    features: {
      ...config.features,
      ambient: { type: 'confetti' as const, colors, amount: 'few' as const },
    },
  });

  it('周囲の演出の色が #RRGGBB でないもの（打っている途中）は外して見せる', () => {
    expect(previewConfig(ambient(['#FF0000', '#00', '#0000FF'])).features.ambient).toEqual({
      type: 'confetti',
      colors: ['#FF0000', '#0000FF'],
      amount: 'few',
    });
  });

  it('見せられる色が 1 つも無ければ、演出は なし で見せる', () => {
    expect(previewConfig(ambient(['', '#G'])).features.ambient).toEqual({ type: 'none' });
  });

  it('見せられる設定はそのまま返す（画像トラッキングも）', () => {
    expect(previewConfig(config)).toBe(config);
    expect(previewConfig(itConfig)).toBe(itConfig);
  });

  it('光らせた物の色が #RRGGBB でない（打っている途中）間は、その物だけ光らせずに見せる', () => {
    const objects: Ar360Config['objects'] = [
      { shape: 'star', color: '#FF', label: 'A', glow: true },
      { shape: 'box', color: '#00FF00', label: 'B', glow: true },
      { shape: 'cone', color: '#0', label: 'C' },
    ];
    const typing = { ...config, objects };
    expect(previewConfig(typing).objects).toEqual([
      { shape: 'star', color: '#FF', label: 'A', glow: false },
      objects[1],
      objects[2],
    ]);
    const valid = { ...config, objects: objects.slice(1) };
    expect(previewConfig(valid)).toBe(valid);
  });

  it('色がすべて正しい・演出が無い・なし のときは、そのまま返す', () => {
    const valid = ambient(['#FF0000']);
    expect(previewConfig(valid)).toBe(valid);
    expect(previewConfig(config)).toBe(config);
    const none = {
      ...config,
      features: { ...config.features, ambient: { type: 'none' as const } },
    };
    expect(previewConfig(none)).toBe(none);
  });
});

describe('sameConfig', () => {
  it('オブジェクトの光らせるは「書いていない」と false を同じとみなす（光らせる 決定 8）', () => {
    const at = (glow: boolean | undefined) => ({
      ...config,
      objects: config.objects.map((o, i) => (i === 0 ? { ...o, glow } : o)),
    });
    const { glow: _, ...plain } = { ...config.objects[0], glow: false };
    const missing = { ...config, objects: [plain, ...config.objects.slice(1)] };
    expect(sameConfig(missing, at(false))).toBe(true);
    expect(sameConfig(at(false), missing)).toBe(true);
    expect(sameConfig(missing, at(true))).toBe(false);
    expect(sameConfig(at(false), at(true))).toBe(false);
  });

  it('かざす画像を PC の画面に出すかは「書いていない」と false を同じとみなす（lp-target-on-pc.md の R9）', () => {
    const at = (more: object) => ({ ...itConfig, target: { file: 'image-1.jpg', ...more } });
    expect(sameConfig(at({}), at({ showOnPc: false }))).toBe(true);
    expect(sameConfig(at({}), at({ showOnPc: true }))).toBe(false);
    expect(sameConfig(at({ showOnPc: false }), at({ showOnPc: true }))).toBe(false);
  });

  it('オブジェクトのはずれは「書いていない」と false を同じとみなす', () => {
    const at = (more: object) => ({
      ...config,
      objects: config.objects.map((o, i) => (i === 0 ? { ...o, ...more } : o)),
    });
    expect(sameConfig(config, at({ decoy: false }))).toBe(true);
    expect(sameConfig(config, at({ decoy: false, glow: false }))).toBe(true);
    expect(sameConfig(config, at({ decoy: true }))).toBe(false);
    expect(sameConfig(config, at({ decoy: false, glow: true }))).toBe(false);
  });

  it('オブジェクトの揺れ方は「書いていない」と「ふわふわ浮く」を同じとみなす（ar360-object-motion.md の R7）', () => {
    const at = (more: object) => ({
      ...config,
      objects: config.objects.map((o, i) => (i === 0 ? { ...o, ...more } : o)),
    });
    expect(sameConfig(config, at({ motion: 'float' }))).toBe(true);
    expect(sameConfig(at({ motion: 'float', decoy: false }), config)).toBe(true);
    expect(sameConfig(config, at({ motion: 'still' }))).toBe(false);
    expect(sameConfig(at({ motion: 'float' }), at({ motion: 'bounce' }))).toBe(false);
  });

  it('周囲の演出は「設定に無い」と「なし」を同じとみなす（決定 122）', () => {
    const none = {
      ...config,
      features: { ...config.features, ambient: { type: 'none' as const } },
    };
    const snow = {
      ...config,
      features: {
        ...config.features,
        ambient: { type: 'snow' as const, colors: ['#FFFFFF'], amount: 'few' as const },
      },
    };
    expect(sameConfig(config, none)).toBe(true);
    expect(sameConfig(none, config)).toBe(true);
    expect(sameConfig(config, snow)).toBe(false);
    expect(sameConfig(none, snow)).toBe(false);
  });

  it('撮影ボタンは「設定に無い」と「出さない」を同じとみなす（決定 162）', () => {
    const none = { ...config, ui: { ...config.ui, photo: 'none' as const } };
    const top = { ...config, ui: { ...config.ui, photo: 'top' as const } };
    expect(sameConfig(config, none)).toBe(true);
    expect(sameConfig(none, config)).toBe(true);
    expect(sameConfig(config, top)).toBe(false);
    expect(sameConfig(none, top)).toBe(false);
  });

  it('押したときの演出は「設定に無い」と「出さない」を同じとみなす（ar360-tap-burst.md の R7）', () => {
    const none = { ...config, features: { ...config.features, tap: 'none' as const } };
    const hearts = { ...config, features: { ...config.features, tap: 'hearts' as const } };
    expect(sameConfig(config, none)).toBe(true);
    expect(sameConfig(none, config)).toBe(true);
    expect(sameConfig(config, hearts)).toBe(false);
    expect(sameConfig(none, hearts)).toBe(false);
  });

  it('登場のしかたは「設定に無い」と「ふくらむ」を同じとみなす（ar360-entrance-style.md の R6）', () => {
    const pop = { ...config, features: { ...config.features, entrance: 'pop' as const } };
    const none = { ...config, features: { ...config.features, entrance: 'none' as const } };
    expect(sameConfig(config, pop)).toBe(true);
    expect(sameConfig(pop, config)).toBe(true);
    // 「動きなし」は、設定に無いときと動きが違う
    expect(sameConfig(config, none)).toBe(false);
    expect(sameConfig(pop, none)).toBe(false);
  });

  it('写真の文字は「設定に無い」と空を同じとみなす', () => {
    const photo = { ...config, ui: { ...config.ui, photo: 'top' as const } };
    const empty = { ...photo, ui: { ...photo.ui, photoCaption: '' } };
    const text = { ...photo, ui: { ...photo.ui, photoCaption: 'あ' } };
    expect(sameConfig(photo, empty)).toBe(true);
    expect(sameConfig(empty, photo)).toBe(true);
    expect(sameConfig(empty, text)).toBe(false);
    // 撮影ボタンの「出さない」と両方あっても、どちらも設定に無いのと同じ
    const both = { ...config, ui: { ...config.ui, photo: 'none' as const, photoCaption: '' } };
    expect(sameConfig(config, both)).toBe(true);
  });

  it('写真の QR コードは「設定に無い」と OFF を同じとみなす（photo-qr.md の R7）', () => {
    const off = { ...config, ui: { ...config.ui, photoQr: false } };
    const on = { ...config, ui: { ...config.ui, photoQr: true } };
    expect(sameConfig(config, off)).toBe(true);
    expect(sameConfig(off, on)).toBe(false);
  });

  it('写真の枠は「設定に無い」と「なし」を同じとみなす（photo-frame.md の R6）', () => {
    const none = { ...config, ui: { ...config.ui, photoFrame: 'none' as const } };
    const gold = { ...config, ui: { ...config.ui, photoFrame: 'gold' as const } };
    expect(sameConfig(config, none)).toBe(true);
    expect(sameConfig(none, config)).toBe(true);
    expect(sameConfig(none, gold)).toBe(false);
    // 撮影ボタンの「出さない」・空の文字と一緒でも、どれも設定に無いのと同じ
    const all = {
      ...config,
      ui: { ...config.ui, photo: 'none' as const, photoCaption: '', photoFrame: 'none' as const },
    };
    expect(sameConfig(config, all)).toBe(true);
  });

  it('写真の日付は「設定に無い」と false を同じとみなす（photo-date.md の R7）', () => {
    const off = { ...config, ui: { ...config.ui, photoDate: false } };
    const on = { ...config, ui: { ...config.ui, photoDate: true } };
    expect(sameConfig(config, off)).toBe(true);
    expect(sameConfig(off, config)).toBe(true);
    expect(sameConfig(off, on)).toBe(false);
  });

  it('クリアのメッセージは「設定に無い」と「なし」を同じとみなす（決定 172）', () => {
    const none = {
      ...config,
      features: { ...config.features, completion: { type: 'none' as const } },
    };
    const message = {
      ...config,
      features: {
        ...config.features,
        completion: { type: 'message' as const, heading: 'おめでとう', text: '' },
      },
    };
    expect(sameConfig(config, none)).toBe(true);
    expect(sameConfig(none, config)).toBe(true);
    expect(sameConfig(config, message)).toBe(false);
    expect(sameConfig(none, message)).toBe(false);
  });

  it('クリアのカードのコードは「無い」と空を同じとみなす（find-game-clear-code.md の R7）', () => {
    const withCode = (code?: string) => ({
      ...config,
      features: {
        ...config.features,
        completion: {
          type: 'message' as const,
          heading: 'クリア',
          text: '',
          ...(code !== undefined && { code }),
        },
      },
    });
    expect(sameConfig(withCode(), withCode(''))).toBe(true);
    expect(sameConfig(withCode(), withCode('AKI'))).toBe(false);
  });

  it('演出の「なし」とクリアのメッセージの「なし」が両方あっても、どちらも設定に無いのと同じ', () => {
    const both = {
      ...config,
      features: {
        ...config.features,
        ambient: { type: 'none' as const },
        completion: { type: 'none' as const },
      },
      ui: { ...config.ui, photo: 'none' as const },
    };
    expect(sameConfig(config, both)).toBe(true);
  });

  it('キーの順・undefined の項目に関わらず同じ値なら true', () => {
    expect(
      sameConfig({ a: 1, b: { c: [1, { d: 2, e: 3 }] } }, { b: { c: [1, { e: 3, d: 2 }] }, a: 1 }),
    ).toBe(true);
    expect(sameConfig({ a: 1, x: undefined }, { a: 1 })).toBe(true);
    expect(sameConfig({ a: 1 }, { a: 2 })).toBe(false);
    expect(sameConfig({ a: [1, 2] }, { a: [2, 1] })).toBe(false);
    expect(sameConfig({ a: [1] }, { a: { 0: 1 } })).toBe(false);
    expect(sameConfig({ a: null }, { a: {} })).toBe(false);
    expect(sameConfig({ ab: 1 }, { a: 1, b: undefined })).toBe(false);
    expect(sameConfig({ b: 1, a: 2 }, { a: 1, b: 2 })).toBe(false);
    expect(sameConfig(undefined, undefined)).toBe(true);
    expect(sameConfig(undefined, 'undefined')).toBe(false);
    expect(sameConfig('x', 'x')).toBe(true);
    // 配列の要素の区切り・undefined の要素も区別する
    expect(sameConfig({ a: [1, 2] }, { a: [12] })).toBe(false);
    expect(sameConfig({ a: [undefined] }, { a: [] })).toBe(false);
  });
});

describe('objectPosition / placeObjectAt', () => {
  it('X・Y・Z は体験する人が原点、方角 0 は Z が負・方角 90 は X が正', () => {
    // ring・距離 6・4 個 → 0, 90, 180, 270 度
    expect(objectPosition(config, 0)).toEqual({ x: 0, y: 0, z: -6 });
    expect(objectPosition(config, 1)).toEqual({ x: 6, y: 1, z: 0 });
    expect(objectPosition(config, 2)).toEqual({ x: 0, y: 0, z: 6 });
    expect(objectPosition(config, 3)).toEqual({ x: -6, y: 0, z: 0 });
    expect(Object.is(objectPosition(config, 1).z, -0)).toBe(false);
    // 正面のわずかに左（X が −0.05 未満に丸まらない）でも X は −0 にしない
    const nearFront = placeObjectAt(config, 0, { x: -0.01, y: 0, z: -6 });
    expect(Object.is(objectPosition(nearFront, 0).x, 0)).toBe(true);
  });

  it('X・Y・Z へ置くと、方角・距離・高さに直して「個別に指定」にする（他は見えている位置のまま）', () => {
    const moved = placeObjectAt(config, 1, { x: 3, y: 1, z: -4 });
    expect(moved.layout).toEqual({ type: 'manual' });
    expect(moved.objects[1]).toMatchObject({ azimuth: 36.9, distance: 5, height: 1 });
    expect(objectPosition(moved, 1)).toEqual({ x: 3, y: 1, z: -4 });
    expect(moved.objects[0]).toMatchObject({ azimuth: 0, distance: 6 });
    expect(placeObjectAt(config, 0, { x: -3, y: 0, z: 0 }).objects[0]).toMatchObject({
      azimuth: 270,
      distance: 3,
    });
    expect(placeObjectAt(config, 0, { x: 0, y: 0, z: 2 }).objects[0]).toMatchObject({
      azimuth: 180,
    });
  });

  it('距離は 1〜20 m、高さは −2〜5 m の内側で止める（真上は正面 1 m）', () => {
    expect(placeObjectAt(config, 0, { x: 0.5, y: 9, z: 0 }).objects[0]).toMatchObject({
      azimuth: 90,
      distance: 1,
      height: 5,
    });
    expect(placeObjectAt(config, 0, { x: 0, y: -9, z: -30 }).objects[0]).toMatchObject({
      azimuth: 0,
      distance: 20,
      height: -2,
    });
    expect(placeObjectAt(config, 0, { x: 0, y: 0, z: 0 }).objects[0]).toMatchObject({
      azimuth: 0,
      distance: 1,
    });
    expect(placeObjectAt(config, 0, { x: 0.04, y: 1.04, z: -5.06 }).objects[0]).toMatchObject({
      distance: 5.1,
      height: 1,
    });
  });
});

describe('並べ方の距離の欄が空のときの位置', () => {
  it.each(['ring', 'arc', 'spiral'] as const)(
    '%s: 距離 5 m とみなし、1 つの欄だけを直しても、ほかの位置が壊れない',
    (type) => {
      const layout = { type, distance: Number.NaN, ...(type === 'arc' ? { width: 120 } : {}) };
      const empty = { ...config, layout } as Ar360Config;
      const at = objectPosition(empty, 2);
      expect(at).toEqual(
        objectPosition({ ...config, layout: { ...layout, distance: 5 } } as Ar360Config, 2),
      );
      const moved = placeObjectAt(empty, 2, { ...at, x: 2 });
      expect(draftErrors(moved, uploads, [])).toEqual([]);
      const twice = duplicateObject(duplicateObject(moved, 0), 0);
      expect(twice.objects[4]?.azimuth).not.toBe(twice.objects[5]?.azimuth);
    },
  );
});

describe('nudgeObject（editor-arrow-keys.md の R1・R3・R4）', () => {
  const at = (x: number, y: number, z: number) => placeObjectAt(editConfig, 0, { x, y, z });
  const position = (config: Ar360Config) => objectPosition(config, 0);

  it('選んだ向きにだけ 0.1 m 動く', () => {
    const from = at(0, 0, -5);
    expect(position(nudgeObject(from, 0, 'x', 1))).toEqual({ x: 0.1, y: 0, z: -5 });
    expect(position(nudgeObject(from, 0, 'z', -1))).toEqual({ x: 0, y: 0, z: -5.1 });
    expect(position(nudgeObject(from, 0, 'y', -1))).toEqual({ x: 0, y: -0.1, z: -5 });
  });

  it('範囲の端では、同じ設定を返す', () => {
    const top = at(0, 5, -20);
    expect(nudgeObject(top, 0, 'y', 1)).toBe(top);
    expect(nudgeObject(top, 0, 'z', -1)).toBe(top);
    expect(position(nudgeObject(top, 0, 'z', 1))).toEqual({ x: 0, y: 5, z: -19.9 });
    const near = at(0, 0, -1);
    expect(nudgeObject(near, 0, 'z', 1)).toBe(near);
    // 斜めの端でも、円に沿って滑らない
    const corner = at(6.7, 0, -18.9);
    expect(nudgeObject(corner, 0, 'x', 1)).toBe(corner);
    expect(nudgeObject(corner, 0, 'z', -1)).toBe(corner);
    expect(position(nudgeObject(corner, 0, 'x', -1))).toEqual({ x: 6.6, y: 0, z: -18.9 });
    // 正面の端では、横へは動ける
    expect(position(nudgeObject(at(0, 0, -20), 0, 'x', 1))).toEqual({ x: 0.1, y: 0, z: -20 });
  });

  it('端の近くで押し続けても、円に沿って滑り続けない（R4）', () => {
    const slides: number[] = [];
    for (let degree = 0; degree < 360; degree += 3) {
      const rad = (degree * Math.PI) / 180;
      for (const axis of ['x', 'z'] as const) {
        const other = axis === 'x' ? 'z' : 'x';
        let config = at(Math.sin(rad) * 20, 0, Math.cos(rad) * 20);
        const start = position(config);
        for (let i = 0; i < 40; i += 1) config = nudgeObject(config, 0, axis, 1);
        slides.push(Math.abs(position(config)[other] - start[other]));
      }
    }
    expect(Math.max(...slides)).toBeLessThan(0.25);
  });

  it('高さだけを動かすときは、方角と距離を変えない（R3）', () => {
    const [first, ...rest] = editConfig.objects;
    const placed = { ...first, azimuth: 184.1, distance: 19.3, height: 0 } as typeof first;
    const config = {
      ...editConfig,
      layout: { type: 'manual' },
      objects: [placed, ...rest.map((o) => ({ ...o, azimuth: 0, distance: 5 }))],
    } as Ar360Config;
    expect(nudgeObject(config, 0, 'y', 1).objects[0]).toEqual({ ...placed, height: 0.1 });
  });

  it.each([
    [0.25, -1, 0.2],
    [-0.25, -1, -0.3],
    [0.95, -1, 0.9],
    [4.96, 1, 5],
    [-1.98, -1, -2],
  ])('高さが半端な %d でも、押した向き（%d）へ動く（R3）', (height, sign, expected) => {
    const from = at(0, 0, -5);
    const objects = from.objects.map((o) => ({ ...o, height }));
    expect(nudgeObject({ ...from, objects }, 0, 'y', sign).objects[0]?.height).toBeCloseTo(
      expected,
    );
  });

  it('方角と距離に丸めても、どこからでも 1 回ごとに動き、横にずれない（決定 5）', () => {
    const stops: string[] = [];
    let drift = 0;
    for (let x = -13; x <= 13; x += 2.6) {
      for (let z = -13; z <= 13; z += 2.6) {
        for (const [axis, sign] of [
          ['x', 1],
          ['x', -1],
          ['z', 1],
          ['z', -1],
        ] as const) {
          const other = axis === 'x' ? 'z' : 'x';
          let config = at(x, 0, z);
          const start = position(config);
          for (let i = 0; i < 12; i += 1) {
            const before = position(config);
            config = nudgeObject(config, 0, axis, sign);
            const after = position(config);
            const near = Math.hypot(before[axis] + sign * 0.2, before[other]) <= 1.2;
            if (!near && (after[axis] - before[axis]) * sign < 0.05)
              stops.push(JSON.stringify(before));
            if (!near) drift = Math.max(drift, Math.abs(after[other] - start[other]));
          }
        }
      }
    }
    expect(stops).toEqual([]);
    expect(drift).toBeLessThan(0.15);
  });

  it('並べ方が型なら「個別に指定」になり、ほかの物は動かない', () => {
    const ring = { ...editConfig, layout: { type: 'ring', distance: 4 } } as Ar360Config;
    const next = nudgeObject(ring, 0, 'x', 1);
    expect(next.layout).toEqual({ type: 'manual' });
    expect(objectPosition(next, 1)).toEqual(objectPosition(ring, 1));
  });
});

describe('normalizeAngle / transformObject', () => {
  it('角度は −180〜180 度・1 度に丸める（180 はそのまま、−180 は −180）', () => {
    expect(
      [0, 90.4, 179.6, 180, 181, 270, 360, 540, -180, -181, -90.6, -360].map(normalizeAngle),
    ).toEqual([0, 90, 180, 180, -179, -90, 0, 180, -180, 179, -91, 0]);
  });

  it('向きと大きさを変える（大きさは 0.2〜3 倍・0.01 に丸める）。他のオブジェクトは変えない', () => {
    const turned = transformObject(config, 1, { rotation: { x: 10.4, y: 270, z: -45 } });
    expect(turned.objects[1]).toEqual({
      ...config.objects[1],
      rotation: { x: 10, y: -90, z: -45 },
    });
    expect(turned.objects[0]).toBe(config.objects[0]);
    expect(transformObject(config, 0, { scale: 1.234 }).objects[0]?.scale).toBe(1.23);
    expect(transformObject(config, 0, { scale: 9 }).objects[0]?.scale).toBe(3);
    expect(transformObject(config, 0, { scale: 0.01 }).objects[0]?.scale).toBe(0.2);
    expect(transformObject(config, 0, {}).objects[0]).toEqual(config.objects[0]);
    expect(transformObject(config, 0, { scale: 2 }).objects[0]).not.toHaveProperty('rotation');
  });
});

describe('setBlockText / setBlockItems', () => {
  const lp = (config: Ar360Config) => config.lp.blocks;
  const withList: Ar360Config = {
    ...config,
    lp: {
      ...config.lp,
      blocks: [
        ...config.lp.blocks,
        { type: 'list', items: ['一', '二'] },
        { type: 'spacer', size: 'small' },
        { type: 'note', text: '注意' },
      ],
    },
  };

  it('見出し・文・開始ボタンの文字を書き換え、他の部品と元の設定は変えない', () => {
    const heading = setBlockText(withList, 0, '星の森');
    expect(lp(heading)[0]).toEqual({ type: 'heading', text: '星の森', size: 'large' });
    expect(lp(heading).slice(1)).toEqual(lp(withList).slice(1));
    expect(lp(withList)[0]).toEqual({ type: 'heading', text: '見出し', size: 'large' });
    expect(lp(setBlockText(withList, 1, '一行目\n二行目'))[1]).toEqual({
      type: 'text',
      text: '一行目\n二行目',
    });
    expect(lp(setBlockText(withList, 2, '開始'))[2]).toEqual({ type: 'button', text: '開始' });
    // 注意書きも文と同じく書き換えられ、改行を保つ（決定 190）
    expect(lp(setBlockText(withList, 5, '※ 一\n※ 二'))[5]).toEqual({
      type: 'note',
      text: '※ 一\n※ 二',
    });
  });

  it('文字の無い部品・範囲外の番号では同じ設定を返す', () => {
    expect(setBlockText(withList, 3, 'x')).toBe(withList);
    expect(setBlockText(withList, 4, 'x')).toBe(withList);
    expect(setBlockText(withList, 6, 'x')).toBe(withList);
    expect(setBlockText(withList, -1, 'x')).toBe(withList);
    // 区切り線もキャンバスで文字を書き換える対象にしない（決定 207）
    const withDivider = {
      ...withList,
      lp: { ...withList.lp, blocks: [{ type: 'divider' as const }] },
    };
    expect(setBlockText(withDivider, 0, 'x')).toBe(withDivider);
  });

  it('共有ボタンの文字を書き換える（lp-share-button.md の R5）', () => {
    const withShare = {
      ...withList,
      lp: { ...withList.lp, blocks: [{ type: 'share' as const, text: '友だちに教える' }] },
    };
    expect(lp(setBlockText(withShare, 0, 'シェアする'))).toEqual([
      { type: 'share', text: 'シェアする' },
    ]);
  });

  it('箇条書きの行を書き換え、箇条書きでなければ同じ設定を返す', () => {
    const next = setBlockItems(withList, 3, ['いち', 'に']);
    expect(lp(next)[3]).toEqual({ type: 'list', items: ['いち', 'に'] });
    expect(lp(next).slice(0, 3)).toEqual(lp(withList).slice(0, 3));
    expect(lp(next).slice(4)).toEqual(lp(withList).slice(4));
    expect(setBlockItems(withList, 0, ['x'])).toBe(withList);
    expect(setBlockItems(withList, 9, ['x'])).toBe(withList);
  });

  it('よくある質問は、キャンバスからの書き換えの知らせでは変わらない（lp-faq.md の R4）', () => {
    const faq = { type: 'faq' as const, questions: [{ question: '有料？', answer: '無料です' }] };
    const base: Ar360Config = { ...config, lp: { ...config.lp, blocks: [faq] } };
    expect(setBlockText(base, 0, 'x')).toBe(base);
    expect(setBlockItems(base, 0, ['x'])).toBe(base);
  });

  it('写真の並びは、キャンバスからの書き換えの知らせでは変わらない（lp-photos.md の R4）', () => {
    const photo = { file: 'image-2.png', caption: '店内' };
    const photos = { type: 'photos' as const, photos: [photo, photo] };
    const base: Ar360Config = { ...config, lp: { ...config.lp, blocks: [photos] } };
    expect(setBlockText(base, 0, 'x')).toBe(base);
    expect(setBlockItems(base, 0, ['x'])).toBe(base);
  });

  it('流れは、キャンバスからの書き換えの知らせでは変わらない（lp-steps.md の R4）', () => {
    const step = { title: '体験する', detail: '' };
    const steps = { type: 'steps' as const, steps: [step, step] };
    const base: Ar360Config = { ...config, lp: { ...config.lp, blocks: [steps] } };
    expect(setBlockText(base, 0, 'x')).toBe(base);
    expect(setBlockItems(base, 0, ['x'])).toBe(base);
  });

  it('開催概要は、キャンバスからの書き換えの知らせでは変わらない（lp-overview.md の R4）', () => {
    const overview = { type: 'overview' as const, rows: [{ label: '期間', value: '今月末まで' }] };
    const base: Ar360Config = { ...config, lp: { ...config.lp, blocks: [overview] } };
    expect(setBlockText(base, 0, 'x')).toBe(base);
    expect(setBlockItems(base, 0, ['x'])).toBe(base);
  });
});

describe('reorderObject（editor-object-order.md の R1・R3・R4）', () => {
  const four: Ar360Config['objects'] = [
    { shape: 'box', color: '#111111', label: 'A' },
    { shape: 'cone', color: '#00FF00', label: 'B', scale: 2, height: 1 },
    { shape: 'star', color: '#333333', label: 'C' },
    { shape: 'gem', color: '#444444', label: 'D' },
  ];
  const labels = (c: Ar360Config) => c.objects.map((o) => o.label);

  it('後ろへ・前へ動かし、その物の設定をすべて一緒に動かす。並べ方と元の設定は変えない', () => {
    const before: Ar360Config = { ...config, layout: { type: 'ring', distance: 6 }, objects: four };
    expect(labels(reorderObject(before, 0, 2))).toEqual(['B', 'C', 'A', 'D']);
    const after = reorderObject(before, 1, 0);
    expect(after).toEqual({ ...before, objects: [four[1], four[0], four[2], four[3]] });
    expect(labels(reorderObject(before, 3, 0))).toEqual(['D', 'A', 'B', 'C']);
    expect(labels(before)).toEqual(['A', 'B', 'C', 'D']);
  });

  it('個別に指定なら、方角・距離も物と一緒に動く（置いた場所は変わらない）', () => {
    const objects = four.map((o, i) => ({ ...o, azimuth: i * 30, distance: 3 + i }));
    const before: Ar360Config = { ...config, layout: { type: 'manual' }, objects };
    expect(reorderObject(before, 0, 1).objects).toEqual([
      objects[1],
      objects[0],
      objects[2],
      objects[3],
    ]);
  });

  it('型の並べ方では 2 つの場所が入れ替わり、距離と決めた高さは変わらない。個別に指定なら場所は動かない', () => {
    const places = (c: Ar360Config) =>
      new Map(placeObjects(c.objects, c.layout).map((place, i) => [labels(c)[i], place]));
    const ring: Ar360Config = { ...config, layout: { type: 'ring', distance: 6 }, objects: four };
    const [before, after] = [places(ring), places(reorderObject(ring, 0, 1))];
    expect(before.get('A')).toMatchObject({ azimuth: 0, distance: 6, height: 0 });
    expect(before.get('B')).toMatchObject({ azimuth: 90, distance: 6, height: 1 });
    expect(after.get('A')).toMatchObject({ azimuth: 90, distance: 6, height: 0 });
    expect(after.get('B')).toMatchObject({ azimuth: 0, distance: 6, height: 1 });
    expect(after.get('C')).toEqual(before.get('C'));
    expect(after.get('D')).toEqual(before.get('D'));
    const manual = toManual(ring);
    expect(places(reorderObject(manual, 0, 3))).toEqual(places(manual));
  });

  it('範囲の外から・範囲の外へは動かさない', () => {
    const before: Ar360Config = { ...config, objects: four };
    expect(reorderObject(before, 0, -1)).toBe(before);
    expect(reorderObject(before, 3, 4)).toBe(before);
    expect(reorderObject(before, 4, 0)).toBe(before);
    expect(reorderObject(before, -1, 0)).toBe(before);
    expect(labels(reorderObject(before, 0, 3))).toEqual(['B', 'C', 'D', 'A']);
  });
});

describe('duplicateObject（editor-duplicate.md の R2）', () => {
  const ball = { shape: 'sphere', color: '#FF0000', label: '', distance: 5, azimuth: 0 } as const;
  const at = (objects: Ar360Config['objects']): Ar360Config => ({
    ...config,
    layout: { type: 'manual' },
    objects,
  });
  const azimuths = (c: Ar360Config) => c.objects.map((o) => o.azimuth);

  it('同じ設定の物を、同じ距離・高さの 1.5 m 右に置く。元の物は変えない', () => {
    const cone = {
      ...ball,
      shape: 'cone',
      label: '宝',
      height: 1.2,
      rotation: { x: 0, y: 30, z: 0 },
      glow: true,
      orbit: 'slow',
    } as const;
    const before = at([cone, { ...ball, azimuth: 180 }]);
    const after = duplicateObject(before, 0);
    expect(after.objects).toEqual([...before.objects, { ...cone, azimuth: 17.3 }]);
  });

  it('右隣に物があれば、その次の空いている場所に置く', () => {
    const once = duplicateObject(at([ball]), 0);
    expect(azimuths(duplicateObject(once, 0))).toEqual([0, 17.3, 34.5]);
    // 奥行きが離れていれば、同じ方角でも空いている
    const far = at([ball, { ...ball, azimuth: 17.3, distance: 8 }]);
    expect(azimuths(duplicateObject(far, 0))).toEqual([0, 17.3, 17.3]);
    // 高さが 1.5 m 離れていれば、同じ方角でも空いている
    expect(
      azimuths(duplicateObject(at([ball, { ...ball, azimuth: 17.3, height: 1.5 }]), 0)),
    ).toEqual([0, 17.3, 17.3]);
    expect(
      azimuths(duplicateObject(at([ball, { ...ball, azimuth: 17.3, height: 1.4 }]), 0)),
    ).toEqual([0, 17.3, 34.5]);
  });

  it('大きい物は倍率に合わせて間隔を広げ、小さい物は 1 倍の間隔のまま', () => {
    expect(azimuths(duplicateObject(at([{ ...ball, scale: 3 }]), 0))).toEqual([0, 53.5]);
    expect(azimuths(duplicateObject(at([{ ...ball, scale: 0.2 }]), 0))).toEqual([0, 17.3]);
    // 隣の物が大きければ、その分も空ける（隣は方角 40 度・3 倍。17.3 度からは約 2 m しか離れていない）
    expect(azimuths(duplicateObject(at([ball, { ...ball, azimuth: 40, scale: 3 }]), 0))).toEqual([
      0, 40, 86.3,
    ]);
  });

  it('方角は 360 度を越えたら 0 度へ戻す', () => {
    expect(azimuths(duplicateObject(at([{ ...ball, azimuth: 350 }]), 0))).toEqual([350, 7.3]);
  });

  it('間隔が 1 周に収まらなければ反対側に、空きが無ければ右隣に置く', () => {
    expect(azimuths(duplicateObject(at([{ ...ball, distance: 1, scale: 3 }]), 0))).toEqual([
      0, 180,
    ]);
    const full = at([0, 90, 180, 270].map((azimuth) => ({ ...ball, distance: 1, azimuth })));
    const after = duplicateObject(full, 1);
    expect(azimuths(after)).toEqual([0, 90, 180, 270, 187.2]);
    expect(parseAr360Config(after).ok).toBe(true);
  });

  it('間隔がちょうど 1 周を割り切るとき、左隣まで使い切る', () => {
    let filled = at([{ ...ball, distance: 1.5 }]);
    for (let i = 0; i < 5; i += 1) filled = duplicateObject(filled, 0);
    expect(azimuths(filled)).toEqual([0, 60, 120, 180, 240, 300]);
  });

  it('大きさの欄が範囲外の物は、範囲の端の大きさとみなして間隔を空ける。増える誤りは複製の大きさだけ', () => {
    expect(azimuths(duplicateObject(at([{ ...ball, scale: 15 }]), 0))).toEqual([0, 53.5]);
    const small = duplicateObject(at([{ ...ball, scale: -0.05 }]), 0);
    expect(small.objects[1]).toMatchObject({ azimuth: 17.3, scale: -0.05 });
    expect(draftErrors(small, uploads, []).map((e) => e.split(':')[0])).toEqual([
      'objects.0.scale',
      'objects.1.scale',
    ]);
    const huge = at([ball, { ...ball, azimuth: 180, scale: 30 }]);
    expect(azimuths(duplicateObject(duplicateObject(huge, 0), 0))).toEqual([0, 180, 17.3, 34.5]);
  });

  it('大きさの欄が空の物があっても、読める方角に重ならず置く', () => {
    const empty = { ...ball, scale: Number.NaN };
    expect(azimuths(duplicateObject(at([empty]), 0))).toEqual([0, 17.3]);
    expect(azimuths(duplicateObject(at([ball, { ...empty, azimuth: 17.3 }]), 0))).toEqual([
      0, 17.3, 34.5,
    ]);
  });

  it('型の並べ方なら、見えている位置のまま「個別に指定」にしてから置く', () => {
    const after = duplicateObject({ ...config, layout: { type: 'ring', distance: 5 } }, 0);
    expect(after.layout).toEqual({ type: 'manual' });
    expect(after.objects.slice(0, -1)).toEqual(
      toManual({ ...config, layout: { type: 'ring', distance: 5 } }).objects,
    );
    expect(after.objects.at(-1)).toEqual({
      ...config.objects[0],
      azimuth: 17.3,
      distance: 5,
      height: 0,
    });
  });

  it('12 個のとき・無い番号のときは変えない', () => {
    const full = at(Array.from({ length: 12 }, () => ball));
    expect(duplicateObject(full, 0)).toBe(full);
    const one = at([ball]);
    expect(duplicateObject(one, 1)).toBe(one);
    expect(duplicateObject(at(Array.from({ length: 11 }, () => ball)), 0).objects).toHaveLength(12);
  });
});

describe('canDuplicateBlock / duplicateBlock（editor-duplicate.md の R4・R5）', () => {
  const lpWith = (blocks: Ar360Config['lp']['blocks']): Ar360Config => ({
    ...config,
    lp: { ...config.lp, blocks },
  });
  const button = { type: 'button', text: '始める' } as const;
  const heading = { type: 'heading', text: '夜の森', size: 'large' } as const;

  it('すぐ下に同じ部品を入れる', () => {
    const base = lpWith([heading, { type: 'howTo' }, button]);
    expect(canDuplicateBlock(base, 0)).toBe(true);
    expect(duplicateBlock(base, 0).lp.blocks).toEqual([
      heading,
      heading,
      { type: 'howTo' },
      button,
    ]);
  });

  it('開始ボタン・無い番号・12 個のときは複製できない', () => {
    const base = lpWith([heading, button]);
    expect(canDuplicateBlock(base, 1)).toBe(false);
    expect(duplicateBlock(base, 1)).toBe(base);
    expect(canDuplicateBlock(base, 2)).toBe(false);
    const of = (count: number) =>
      lpWith([...Array.from({ length: count - 1 }, () => heading), button]);
    expect(canDuplicateBlock(of(11), 0)).toBe(true);
    expect(canDuplicateBlock(of(12), 0)).toBe(false);
  });
});
