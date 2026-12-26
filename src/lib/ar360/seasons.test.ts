import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import { type ImageTrackingConfig, parseImageTrackingConfig } from '../imageTracking/config';
import { type Ar360Config, HEX_COLOR, parseAr360Config } from './config';
import { LP_SEASON_THEMES } from './lpThemes';
import { AMBIENT_DEFAULT_COLORS } from './presets';
import { applySeason, SEASONS, type Season, seasonOf } from './seasons';

const season = (id: string) => SEASONS.find((s) => s.id === id) as Season;
const start: Ar360Config = {
  ...editConfig,
  background: { type: 'scene', scene: 'beach-day' },
};
const withPhoto = (config: Ar360Config): Ar360Config => ({
  ...config,
  ui: { ...config.ui, photo: 'bottom', photoFrame: 'white' },
});

describe('SEASONS', () => {
  it('仕様書の表と同じ 10 種類を、1 年の順に持つ', () => {
    const look = SEASONS.map((s) => [
      s.name,
      s.scene,
      s.ambient.type,
      s.sound,
      s.colors.join('・'),
      s.frame,
    ]);
    expect(look).toEqual([
      [
        'お正月',
        'new-year-shrine',
        'confetti',
        'birds',
        '#F2C14E・#FFFFFF・#D7263D・#2F7D4F',
        'seigaiha',
      ],
      [
        'バレンタイン',
        'sweets-shop',
        'hearts',
        'birds',
        '#E0245E・#5A2A1E・#FFD6E0・#FF8FA8',
        'hearts',
      ],
      ['さくら', 'sakura-day', 'petals', 'birds', '#E56B94・#FFFFFF・#7DB46C・#FFD6E3', 'sakura'],
      [
        'あじさい',
        'hydrangea-garden',
        'rain',
        'rain',
        '#5B4BB5・#8FA8F0・#F4B6D8・#FFFFFF・#3BA99C',
        'instant',
      ],
      [
        '夏祭り',
        'summer-festival-night',
        'lanterns',
        'insects',
        '#FF5A3C・#FFD23F・#3FC1F0・#FFFFFF・#FF7EB6',
        'stars',
      ],
      [
        'ひまわり',
        'sunflower-field',
        'butterflies',
        'cicadas',
        '#FF8C1A・#FFFFFF・#E5383B・#2E9E5B・#FFD23F',
        'white',
      ],
      [
        '紅葉',
        'autumn-garden-day',
        'leaves',
        'stream',
        '#D9452B・#F2A03D・#F4D35E・#7A3E1D・#FFF3E0',
        'maple',
      ],
      [
        'ハロウィン',
        'halloween-garden',
        'sparkle',
        'wind',
        '#FF7A1A・#9B5DE5・#B6FF3B・#FFF1E0',
        'halloween',
      ],
      [
        'クリスマス',
        'christmas-room',
        'stars',
        'fire',
        '#C81E3A・#1E8E3E・#F4C542・#FFFFFF',
        'gold',
      ],
      [
        '雪',
        'snow-forest-dusk',
        'snow',
        'wind',
        '#5AA9E6・#FFFFFF・#2A5FA8・#BFE3FF・#F7B267',
        'snow',
      ],
    ]);
    expect(season('newYear').ambient).toEqual({
      type: 'confetti',
      colors: ['#D7263D', '#F2C14E', '#FFFFFF'],
      amount: 'normal',
    });
    expect(season('halloween').ambient).toEqual({
      type: 'sparkle',
      colors: ['#FF9A3C', '#C08BFF'],
      amount: 'normal',
    });
  });

  it('お正月とハロウィンのほかは、周囲の演出の既定の色と「ふつう」の量', () => {
    for (const { id, ambient } of SEASONS) {
      if (id === 'newYear' || id === 'halloween' || ambient.type === 'none') continue;
      expect(ambient.colors).toEqual(AMBIENT_DEFAULT_COLORS[ambient.type]);
      expect(ambient.amount).toBe('normal');
    }
  });

  it('LP の季節・行事のセットと、id・名前・順がそろっている', () => {
    const names = (list: readonly { id: string; name: string }[]) =>
      list.map(({ id, name }) => [id, name]);
    expect(names(SEASONS)).toEqual(names(LP_SEASON_THEMES));
  });

  it('物の色は大文字の正しい形で、同じ色を 2 回使わない', () => {
    for (const { colors } of SEASONS) {
      expect(new Set(colors).size).toBe(colors.length);
      for (const color of colors) {
        expect(color).toMatch(HEX_COLOR);
        expect(color).toBe(color.toUpperCase());
      }
    }
  });
});

describe('applySeason', () => {
  it('景色・周囲の演出・環境音・物の色・写真の枠だけを変える', () => {
    const before = withPhoto(start);
    const next = applySeason(before, season('summerFestival'));
    expect(next).toEqual({
      ...before,
      background: { type: 'scene', scene: 'summer-festival-night' },
      features: {
        ...before.features,
        ambient: season('summerFestival').ambient,
        ambientSound: 'insects',
      },
      objects: before.objects.map((o, i) => ({
        ...o,
        color: ['#FF5A3C', '#FFD23F', '#3FC1F0', '#FFFFFF'][i],
      })),
      ui: { ...before.ui, photoFrame: 'stars' },
    });
  });

  it('どのセットも、検証を通る設定になり、選んだセットとして見分けられる', () => {
    for (const s of SEASONS) {
      const next = applySeason(withPhoto(start), s);
      expect(parseAr360Config(next)).toMatchObject({ ok: true });
      expect(seasonOf(next)).toBe(s.id);
    }
  });

  it('鳴る音が環境音だけで音のボタンを出していても、どのセットも検証を通る', () => {
    const before: Ar360Config = {
      ...start,
      features: { ...start.features, ambientSound: 'waves' },
      ui: { ...start.ui, sound: 'top' },
    };
    expect(parseAr360Config(before)).toMatchObject({ ok: true });
    for (const s of SEASONS) {
      expect(parseAr360Config(applySeason(before, s))).toMatchObject({ ok: true });
    }
  });

  it.each([undefined, 'none'] as const)('撮影ボタンが %s なら、写真の枠は変えない', (photo) => {
    const before = { ...start, ui: { ...start.ui, photo, photoFrame: undefined } };
    const next = applySeason(before, season('christmas'));
    expect(next.ui).toBe(before.ui);
    expect(seasonOf(next)).toBe('christmas');
  });

  it('自分の 360 度画像も、景色に置き換える', () => {
    const file = `${'a'.repeat(64)}.jpg`;
    const next = applySeason({ ...start, background: { type: 'image', file } }, season('snow'));
    expect(next.background).toEqual({ type: 'scene', scene: 'snow-forest-dusk' });
  });

  it('同じ景色なら正面の向きを残し、別の景色なら残さない', () => {
    const turned: Ar360Config = {
      ...start,
      background: { type: 'scene', scene: 'sakura-day', turn: 90 },
    };
    const sakura = applySeason(turned, season('sakura'));
    expect(sakura.background).toEqual({ type: 'scene', scene: 'sakura-day', turn: 90 });
    expect(seasonOf(sakura)).toBe('sakura');
    expect(applySeason(sakura, season('snow')).background).toEqual({
      type: 'scene',
      scene: 'snow-forest-dusk',
    });
  });

  it('景色めぐりに同じ景色があれば、それだけを外す', () => {
    const tour = (sceneTour: Ar360Config['features']['sceneTour']) =>
      applySeason({ ...start, features: { ...start.features, sceneTour } }, season('autumn'));
    const next = tour(['autumn-garden-day', 'candy-land']);
    expect(next.features.sceneTour).toEqual(['candy-land']);
    expect(parseAr360Config(next)).toMatchObject({ ok: true });
    expect(tour(['candy-land']).features.sceneTour).toEqual(['candy-land']);
    expect(tour(undefined).features.sceneTour).toBeUndefined();
  });

  it('全部見つけたときの景色が同じなら「変えない」にし、違えばそのまま', () => {
    const clear = (clearScene: Ar360Config['features']['clearScene']) =>
      applySeason(
        { ...start, features: { ...start.features, findGame: true, clearScene } },
        season('snow'),
      );
    const next = clear('snow-forest-dusk');
    expect(next.features.clearScene).toBe('none');
    expect(parseAr360Config(next)).toMatchObject({ ok: true });
    expect(clear('candy-land').features.clearScene).toBe('candy-land');
    expect(clear(undefined).features.clearScene).toBeUndefined();
  });

  it('打ちかけの色があっても、正しい設定になる', () => {
    const typing: Ar360Config = {
      ...start,
      objects: start.objects.map((o) => ({ ...o, color: '#FF' })),
      features: {
        ...start.features,
        ambient: { type: 'snow', colors: ['#FF'], amount: 'many' },
      },
    };
    expect(parseAr360Config(applySeason(typing, season('hydrangea')))).toMatchObject({ ok: true });
  });

  it('もう当ててあるセットなら、同じ設定をそのまま返す（小文字の色も同じとみる）', () => {
    const valentine = applySeason(start, season('valentine'));
    const lower: Ar360Config = {
      ...valentine,
      objects: valentine.objects.map((o) => ({ ...o, color: o.color.toLowerCase() })),
      features: {
        ...valentine.features,
        ambient: { type: 'hearts', colors: ['#ff5c8a', '#ff9ebb'], amount: 'normal' },
      },
    };
    expect(seasonOf(lower)).toBe('valentine');
    expect(applySeason(lower, season('valentine'))).toBe(lower);
  });
});

describe('seasonOf', () => {
  const snow = applySeason(withPhoto(start), season('snow'));

  it('当てていなければ null', () => {
    expect(seasonOf(start)).toBeNull();
  });

  it.each<[string, Ar360Config]>([
    ['景色', { ...snow, background: { type: 'scene', scene: 'candy-land' } }],
    ['環境音', { ...snow, features: { ...snow.features, ambientSound: 'fire' } }],
    [
      '周囲の演出の量',
      {
        ...snow,
        features: {
          ...snow.features,
          ambient: { type: 'snow', colors: ['#FFFFFF'], amount: 'many' },
        },
      },
    ],
    [
      '物の色',
      { ...snow, objects: snow.objects.map((o, i) => (i === 1 ? { ...o, color: '#000000' } : o)) },
    ],
    ['写真の枠', { ...snow, ui: { ...snow.ui, photoFrame: 'gold' } }],
  ])('%s を直すと外れる', (_, config) => {
    expect(seasonOf(snow)).toBe('snow');
    expect(seasonOf(config)).toBeNull();
  });
});

describe('画像トラッキング（editor-part-season-sets.md）', () => {
  const at = { x: 0, y: 0, z: 0, size: 0.5, tilt: 90, appear: 'fade' } as const;
  const shape = { type: 'shape', shape: 'box', spin: true, color: '#000000', ...at } as const;
  const text = { type: 'text', text: 'ようこそ', color: '#123456', ...at } as const;
  const before: ImageTrackingConfig = {
    ...itConfig,
    parts: [shape, text, shape],
    features: {
      fireworks: true,
      foundLight: 'sweep',
      tapSound: 'drum',
      ambient: { type: 'none' },
      tap: { type: 'confetti', colors: ['#AAAAAA', '#BBBBBB'] },
    },
  };

  it('周囲の演出・環境音と、3D の形・タップの演出の色だけを変える', () => {
    expect(applySeason(before, season('summerFestival'))).toEqual({
      ...before,
      parts: [{ ...shape, color: '#FF5A3C' }, text, { ...shape, color: '#FFD23F' }],
      features: {
        ...before.features,
        ambient: season('summerFestival').ambient,
        ambientSound: 'insects',
        tap: { type: 'confetti', colors: ['#FF5A3C', '#FFD23F'] },
      },
    });
  });

  it('色を変えられる物が無くても、周囲の演出と環境音を変える', () => {
    const next = applySeason(itConfig, season('snow'));
    expect(next).toEqual({
      ...itConfig,
      features: { ...itConfig.features, ambient: season('snow').ambient, ambientSound: 'wind' },
    });
    expect(seasonOf(next)).toBe('snow');
  });

  it('どのセットも検証を通り、選んだセットとして見分けられる。鳴る音が環境音だけでもよい', () => {
    const quiet: ImageTrackingConfig = {
      ...before,
      features: { ...before.features, tapSound: 'none', ambientSound: 'waves' },
      ui: { sound: 'top' },
    };
    for (const config of [before, quiet]) {
      expect(parseImageTrackingConfig(config)).toMatchObject({ ok: true });
      expect(seasonOf(config)).toBeNull();
      for (const s of SEASONS) {
        const next = applySeason(config, s);
        expect(parseImageTrackingConfig(next)).toMatchObject({ ok: true });
        expect(seasonOf(next)).toBe(s.id);
      }
    }
  });

  it('もう当ててあるセットなら同じ設定を返し（小文字の色も同じとみる）、どれか直すと外れる', () => {
    const sakura = applySeason(before, season('sakura'));
    const lower = {
      ...sakura,
      parts: sakura.parts.map((p) => (p.type === 'shape' ? { ...p, color: '#e56b94' } : p)),
    };
    const one = { ...lower, parts: lower.parts.slice(0, 2) };
    expect(applySeason(one, season('sakura'))).toBe(one);
    const { features } = sakura;
    expect(seasonOf({ ...sakura, features: { ...features, ambientSound: 'fire' } })).toBeNull();
    expect(
      seasonOf({
        ...sakura,
        features: {
          ...features,
          tap: { type: 'confetti' as const, colors: ['#000000', '#FFFFFF'] },
        },
      }),
    ).toBeNull();
    expect(
      seasonOf({
        ...sakura,
        features: {
          ...features,
          ambient: { type: 'petals', colors: ['#000000'], amount: 'normal' },
        },
      }),
    ).toBeNull();
    expect(
      seasonOf({
        ...sakura,
        features: {
          ...features,
          ambient: { type: 'petals', colors: ['#FFB7C5', '#FFD9E2'], amount: 'many' },
        },
      }),
    ).toBeNull();
    // 季節で変わらない物を直しても外れない
    expect(seasonOf({ ...sakura, features: { ...features, fireworks: false } })).toBe('sakura');
  });

  it('周囲の演出・タップの演出の打ちかけの色も、どのセットでも誤りの無い色になる', () => {
    const typing = {
      ...before,
      features: {
        ...before.features,
        ambient: { type: 'snow', colors: ['#FF'], amount: 'normal' },
        tap: { type: 'confetti', colors: ['#FF'] },
      },
    } satisfies ImageTrackingConfig;
    expect(parseImageTrackingConfig(typing)).toMatchObject({ ok: false });
    for (const s of SEASONS) {
      expect(parseImageTrackingConfig(applySeason(typing, s))).toMatchObject({ ok: true });
    }
  });
});
