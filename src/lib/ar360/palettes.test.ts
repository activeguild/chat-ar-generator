import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { HEX_COLOR, parseAr360Config } from './config';
import { MAX_OBJECTS } from './editing';
import { applyPalette, PALETTES, usesPalette } from './palettes';

const colorsOf = (config: typeof editConfig) => config.objects.map((o) => o.color);
const palette = { name: '試し', colors: ['#111111', '#222222', '#333333'] };

describe('PALETTES', () => {
  it('10 種類を決まった順に持ち、名前は重ならない', () => {
    // 仕様書の表と同じ
    expect(PALETTES.map((p) => [p.name, p.colors.join('・')])).toEqual([
      ['はっきり', '#F2994A・#2EC4B6・#FFD166・#EF476F・#118AB2'],
      ['パステル', '#FFC6D9・#BDE0FE・#CDEAC0・#FFF1B6・#D7C6FF'],
      ['さくら', '#F7A8C4・#FFD6E3・#E56B94・#FFFFFF・#B8D8A8'],
      ['海', '#0B6FB8・#38B6D8・#9BE3E8・#F4F1DE・#FF8A6B'],
      ['森', '#2F7D4F・#8BBF5A・#D9C36A・#A4683B・#F2E9D0'],
      ['夕焼け', '#FF7A45・#FFB347・#E8507A・#8A4FBF・#FFE0A3'],
      ['夜に映える色', '#FF3CAC・#00E5FF・#B6FF3B・#FFE93B・#9B5CFF'],
      ['クリスマス', '#C81E3A・#1E8E3E・#F4C542・#FFFFFF'],
      ['金と白', '#D4AF37・#FFFFFF・#B88A2A・#F7E7B4'],
      ['和の色', '#C73E3A・#264E86・#E6B422・#F7F2E7・#5B8C5A'],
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

  it('物が 1 つなら 1 色目、12 個なら 3 周して最後が 3 色目', () => {
    const objects = Array.from({ length: 12 }, () => editConfig.objects[0]);
    const all = { ...editConfig, objects } as typeof editConfig;
    expect(colorsOf(applyPalette({ ...all, objects: all.objects.slice(0, 1) }, palette))).toEqual([
      '#111111',
    ]);
    const colors = colorsOf(applyPalette(all, palette));
    expect([colors[3], colors[9], colors[11]]).toEqual(['#111111', '#111111', '#333333']);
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

  it('小文字で書かれた同じ配色を選び直しても、設定は変わらない', () => {
    const p = { name: '試し', colors: ['#AAAAAA', '#BBBBBB'] };
    const applied = applyPalette(editConfig, p);
    const lower = {
      ...applied,
      objects: applied.objects.map((o) => ({ ...o, color: o.color.toLowerCase() })),
    };
    expect(applyPalette(lower, p)).toBe(lower);
  });
});
