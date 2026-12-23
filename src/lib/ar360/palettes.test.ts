import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { HEX_COLOR, parseAr360Config } from './config';
import { MAX_OBJECTS } from './editing';
import { applyPalette, PALETTES, usesPalette } from './palettes';

const colorsOf = (config: typeof editConfig) => config.objects.map((o) => o.color);
const palette = { name: '試し', colors: ['#111111', '#222222', '#333333'] };

describe('PALETTES', () => {
  it('10 種類を決まった順に持ち、名前は重ならない', () => {
    expect(PALETTES.map((p) => p.name)).toEqual([
      'はっきり',
      'パステル',
      'さくら',
      '海',
      '森',
      '夕焼け',
      '夜に映える色',
      'クリスマス',
      '金と白',
      '和の色',
    ]);
  });

  it('どれも 4 色か 5 色で、同じ色を 2 回使わず、色の形が正しい', () => {
    for (const { colors } of PALETTES) {
      expect([4, 5]).toContain(colors.length);
      expect(new Set(colors).size).toBe(colors.length);
      for (const color of colors) expect(color).toMatch(HEX_COLOR);
    }
  });
});

describe('applyPalette', () => {
  it('置いた順に色を割り当て、足りなければ最初の色に戻る。色のほかは変えない', () => {
    const next = applyPalette(editConfig, palette);
    expect(colorsOf(next)).toEqual(['#111111', '#222222', '#333333', '#111111']);
    expect({ ...next, objects: next.objects.map((o, i) => ({ ...o, color: i })) }).toEqual({
      ...editConfig,
      objects: editConfig.objects.map((o, i) => ({ ...o, color: i })),
    });
    // 元の設定は書き換えない
    expect(colorsOf(editConfig)).toEqual(['#FF0000', '#00FF00', '#0000FF', '#FFFFFF']);
  });

  it('物が上限まであっても、どの配色も検証を通る', () => {
    const objects = Array.from({ length: MAX_OBJECTS }, () => ({
      shape: 'box' as const,
      color: '#000000',
      label: '',
    }));
    for (const p of PALETTES) {
      expect(parseAr360Config(applyPalette({ ...editConfig, objects }, p)).ok).toBe(true);
    }
  });

  it('途中まで打った色も、正しい色に置き換わる', () => {
    const [first, ...rest] = editConfig.objects;
    const typing = { ...editConfig, objects: [{ ...first, color: '#FF' }, ...rest] };
    expect(colorsOf(applyPalette(typing as typeof editConfig, palette))[0]).toBe('#111111');
  });
});

describe('usesPalette', () => {
  it('全部の物が割り当てたとおりの色なら真、1 つでも違えば偽。大文字・小文字は区別しない', () => {
    const p = { name: '試し', colors: ['#AAAAAA', '#BBBBBB'] };
    const applied = applyPalette(editConfig, p);
    expect(usesPalette(editConfig, p)).toBe(false);
    expect(usesPalette(applied, p)).toBe(true);
    const lower = applied.objects.map((o) => ({ ...o, color: o.color.toLowerCase() }));
    expect(usesPalette({ ...applied, objects: lower }, p)).toBe(true);
    const oneOff = applied.objects.map((o, i) => (i === 3 ? { ...o, color: '#AAAAAA' } : o));
    expect(usesPalette({ ...applied, objects: oneOff }, p)).toBe(false);
  });
});
