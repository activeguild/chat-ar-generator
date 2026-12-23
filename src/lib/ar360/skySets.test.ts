import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { HEX_COLOR, parseAr360Config } from './config';
import { DEFAULT_CITY, DEFAULT_SEA, DEFAULT_SKY } from './editing';
import { applySkySet, SKY_SETS, type SkySet, usesSkySet } from './skySets';

const setOf = (name: string) => SKY_SETS.find((s) => s.name === name) as SkySet;
const sunset = setOf('夕焼け');
const full = {
  ...DEFAULT_SKY,
  celestialAzimuth: 120,
  clouds: { amount: 'many', color: '#FFFFFF' },
  water: DEFAULT_SEA,
  skyline: DEFAULT_CITY,
} as const;

describe('SKY_SETS', () => {
  it('9 種類を決まった順に持つ', () => {
    // 仕様書の表と同じ
    expect(
      SKY_SETS.map((s) => [
        s.name,
        `${s.sky.top}・${s.sky.middle}・${s.sky.horizon}`,
        s.stars,
        s.celestial,
        `${s.mountains.far}・${s.mountains.near}`,
        `${s.ground}・${s.gridLine}`,
        s.clouds,
        `${s.sea.color}・${s.sea.waveColor}`,
        `${s.city.color}・${s.city.windowColor}`,
      ]),
    ).toEqual([
      [
        '朝',
        '#5B8FD0・#F3C6C0・#FFE3B0',
        0,
        'sun',
        '#B79BB8・#7C7A9E',
        '#9DAF8C・#C2CEB0',
        '#FFEDE3',
        '#4F86AE・#FFE6CF',
        '#6B7395・#FFE7B0',
      ],
      [
        '晴れ',
        '#1F74D1・#6DB5F0・#DDF1FB',
        0,
        'sun',
        '#8FB4D1・#5D9468',
        '#8CBF6E・#B5D99A',
        '#FFFFFF',
        '#1C78B5・#D8F3FB',
        '#8CA0B8・#E3F2FA',
      ],
      [
        'くもり',
        '#7D8B99・#A9B4BD・#D5DADD',
        0,
        'none',
        '#95A1A9・#6B7A78',
        '#84907C・#A7B09F',
        '#EEF1F3',
        '#5D7685・#C6D2D8',
        '#6C7883・#F5E3B5',
      ],
      [
        '夕焼け',
        '#3B3F86・#E0697A・#FFB35C',
        0,
        'sun',
        '#8E4A6E・#4C2C54',
        '#5A3B4C・#86586A',
        '#FFC2A1',
        '#5A3F74・#FFBE85',
        '#3A2348・#FFD27A',
      ],
      [
        '夕暮れ',
        '#141B4D・#4B4A94・#F29A8E',
        60,
        'moon',
        '#4A4478・#252350',
        '#23244A・#3F4177',
        '#8C7DB5',
        '#232A5E・#8E86C4',
        '#1A1B40・#FFD98A',
      ],
      [
        '月夜',
        '#0B1026・#1B2A4A・#3A506B',
        300,
        'moon',
        '#2A3550・#141B2D',
        '#0E1320・#2E6BE5',
        '#5D7291',
        '#12294A・#6C8DB5',
        '#1B2340・#FFD98A',
      ],
      [
        '星空',
        '#03061A・#0B1440・#27366B',
        800,
        'none',
        '#1A2450・#0C1230',
        '#0A0F26・#1E2A55',
        '#2F3D6E',
        '#0A1A3C・#33508C',
        '#0F1632・#FFD98A',
      ],
      [
        '雪景色',
        '#8FB3D3・#C9DCEA・#F4F8FB',
        0,
        'none',
        '#C3D3E0・#9DB3C6',
        '#EEF4F8・#C9D9E5',
        '#FFFFFF',
        '#4E7D9B・#E6F3FA',
        '#8496A8・#FFE3A3',
      ],
      [
        '夢の空',
        '#7B6BD6・#F0A6D8・#FFE1F0',
        0,
        'rainbow',
        '#C9A2E0・#9A7CCB',
        '#D9B8EC・#F3DDFB',
        '#FFF3FB',
        '#8A7BDC・#FDE3F7',
        '#9B86CF・#FFF0B8',
      ],
    ]);
  });

  it('どのセットも、雲・海・街並みを置いた背景で検証を通り、色の形が正しい', () => {
    for (const set of SKY_SETS) {
      const background = applySkySet(full, set);
      expect(parseAr360Config({ ...editConfig, background }).ok).toBe(true);
      for (const color of JSON.stringify(set).match(/#[^"]*/g) ?? []) {
        expect(color).toMatch(HEX_COLOR);
      }
    }
  });
});

describe('applySkySet', () => {
  it('空・星・太陽・山・地面をまとめて変え、方角は変えず、無い雲・海・街並みは足さない', () => {
    // toEqual は、値が undefined の項目が増えても通ってしまう
    expect(applySkySet({ ...DEFAULT_SKY, celestialAzimuth: 120 }, sunset)).toStrictEqual({
      type: 'procedural',
      sky: { top: '#3B3F86', middle: '#E0697A', horizon: '#FFB35C' },
      stars: 0,
      celestial: 'sun',
      celestialAzimuth: 120,
      mountains: { far: '#8E4A6E', near: '#4C2C54' },
      ground: '#5A3B4C',
      gridLine: '#86586A',
    });
  });

  it('置いてある雲・海・街並みは、量と種類をそのままに色だけ合わせる', () => {
    expect(applySkySet(full, sunset)).toMatchObject({
      clouds: { amount: 'many', color: '#FFC2A1' },
      water: { type: 'sea', color: '#5A3F74', waveColor: '#FFBE85' },
      skyline: { type: 'city', color: '#3A2348', windowColor: '#FFD27A' },
    });
  });

  it('「なし」と書いた雲・海・街並みは「なし」のまま', () => {
    const none = {
      ...DEFAULT_SKY,
      clouds: { amount: 'none' },
      water: { type: 'none' },
      skyline: { type: 'none' },
    } as const;
    expect(applySkySet(none, sunset)).toMatchObject({
      clouds: { amount: 'none' },
      water: { type: 'none' },
      skyline: { type: 'none' },
    });
    expect(usesSkySet(none, setOf('月夜'))).toBe(true);
  });

  it('途中まで打った色や空にした星の数も、セットの値に置き換わる', () => {
    const typing = {
      ...full,
      ground: '#FF',
      stars: Number.NaN,
      clouds: { amount: 'few', color: '#FF' },
      water: { type: 'sea', color: '#FF', waveColor: '#FF' },
      skyline: { type: 'city', color: '#FF', windowColor: '#FF' },
    } as const;
    expect(applySkySet(typing, setOf('晴れ'))).toMatchObject({
      ground: '#8CBF6E',
      stars: 0,
      clouds: { amount: 'few', color: '#FFFFFF' },
      water: { type: 'sea', color: '#1C78B5', waveColor: '#D8F3FB' },
      skyline: { type: 'city', color: '#8CA0B8', windowColor: '#E3F2FA' },
    });
  });

  it('小文字で書かれた同じセットを選び直しても、背景は変わらない', () => {
    const applied = applySkySet(full, sunset);
    const lower: typeof applied = JSON.parse(
      JSON.stringify(applied).replace(/#[0-9A-F]{6}/g, (c) => c.toLowerCase()),
    );
    expect(lower).not.toEqual(applied);
    expect(usesSkySet(lower, sunset)).toBe(true);
    expect(applySkySet(lower, sunset)).toBe(lower);
  });
});

describe('usesSkySet', () => {
  it('自動生成の背景の既定は「月夜」', () => {
    expect(SKY_SETS.filter((s) => usesSkySet(DEFAULT_SKY, s)).map((s) => s.name)).toEqual(['月夜']);
  });

  it('どれか 1 つでも違えば偽。方角は比べない', () => {
    const applied = applySkySet(full, sunset);
    expect(usesSkySet(applied, sunset)).toBe(true);
    expect(usesSkySet({ ...applied, celestialAzimuth: 5 }, sunset)).toBe(true);
    const x = '#010101';
    for (const patch of [
      { sky: { ...applied.sky, top: x } },
      { sky: { ...applied.sky, middle: x } },
      { sky: { ...applied.sky, horizon: x } },
      { stars: 1 },
      { celestial: 'moon' as const },
      { mountains: { ...applied.mountains, far: x } },
      { mountains: { ...applied.mountains, near: x } },
      { ground: x },
      { gridLine: x },
      { clouds: { amount: 'many' as const, color: x } },
      { water: { type: 'sea' as const, color: x, waveColor: sunset.sea.waveColor } },
      { water: { type: 'sea' as const, color: sunset.sea.color, waveColor: x } },
      { skyline: { type: 'city' as const, color: x, windowColor: sunset.city.windowColor } },
      { skyline: { type: 'city' as const, color: sunset.city.color, windowColor: x } },
    ]) {
      expect(usesSkySet({ ...applied, ...patch }, sunset)).toBe(false);
    }
  });
});
