import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import type { ImageTrackingConfig, ImageTrackingPart } from '../imageTracking/config';
import { ImageTrackingConfigSchema } from '../imageTracking/config';
import { HEX_COLOR, parseAr360Config } from './config';
import { MAX_OBJECTS } from './editing';
import { applyPalette, hasPaletteColors, PALETTES, usesPalette } from './palettes';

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

describe('画像トラッキングの配色（R7〜R9）', () => {
  const at = { x: 0, y: 0, z: 0, size: 0.5, tilt: 90, appear: 'fade' } as const;
  const shape = (color: string): ImageTrackingPart => ({
    type: 'shape',
    shape: 'box',
    color,
    spin: true,
    ...at,
  });
  const words: ImageTrackingPart = { type: 'text', text: '祝', color: '#14213D', ...at };
  const tap = { type: 'confetti' as const, colors: ['#AAAAAA', '#BBBBBB'] };
  const withParts = (
    parts: ImageTrackingPart[],
    tapped: ImageTrackingConfig['features']['tap'],
  ): ImageTrackingConfig => ({
    ...itConfig,
    parts,
    features: { ...itConfig.features, tap: tapped },
    ui: { sound: 'none' },
  });
  const both = withParts([shape('#000000'), words, shape('#000000')], tap);

  it('3D の形を一覧の順に、タップの演出をいまの色の数だけ変え、ほかは変えない', () => {
    const next = applyPalette(both, palette);
    expect(next).toEqual(
      withParts([shape('#111111'), words, shape('#222222')], {
        type: 'confetti',
        colors: ['#111111', '#222222'],
      }),
    );
    expect(both.parts[0]).toEqual(shape('#000000'));
  });

  it('6 つ目の形は 5 色の配色の 1 色目に戻り、どの配色も検証を通る', () => {
    const six = withParts(Array(6).fill(shape('#000000')), tap);
    const sea = PALETTES[3] as (typeof PALETTES)[number];
    expect(applyPalette(six, sea).parts[5]).toEqual(shape('#0B6FB8'));
    for (const p of PALETTES) {
      expect(ImageTrackingConfigSchema.safeParse(applyPalette(six, p)).success).toBe(true);
    }
  });

  it('形だけ・タップの演出だけなら、ある方だけを変える', () => {
    const none = { type: 'none' as const };
    expect(applyPalette(withParts([shape('#FF')], none), palette)).toEqual(
      withParts([shape('#111111')], none),
    );
    expect(applyPalette(withParts([shape('#000000')], undefined), palette)).toEqual(
      withParts([shape('#111111')], undefined),
    );
    // 形の数に関わらず、タップの演出は 1 色目から数える（上限の 3 色）
    const three = { type: 'confetti' as const, colors: ['#AAAAAA', '#BBBBBB', '#CCCCCC'] };
    const sea = PALETTES[3] as (typeof PALETTES)[number];
    expect(applyPalette(withParts([shape('#000000')], three), sea).features.tap).toEqual({
      type: 'confetti',
      colors: ['#0B6FB8', '#38B6D8', '#9BE3E8'],
    });
    expect(applyPalette(withParts([words], tap), palette)).toEqual(
      withParts([words], { type: 'confetti', colors: ['#111111', '#222222'] }),
    );
  });

  it('形とタップの演出の両方が割り当てたとおりのときだけ真。選び直しても設定は変わらない', () => {
    const applied = applyPalette(both, palette);
    expect(usesPalette(both, palette)).toBe(false);
    expect(usesPalette(applied, palette)).toBe(true);
    expect(applyPalette(applied, palette)).toBe(applied);
    expect(usesPalette({ ...applied, features: { ...applied.features, tap } }, palette)).toBe(
      false,
    );
    expect(usesPalette({ ...applied, parts: both.parts }, palette)).toBe(false);
  });

  it('小文字の同じ色は割り当てたとおりとみなし、設定を変えない', () => {
    const sea = PALETTES[3] as (typeof PALETTES)[number];
    const lower = withParts([shape('#0b6fb8')], { type: 'sparkle', colors: ['#0b6fb8'] });
    expect(applyPalette(lower, sea)).toBe(lower);
  });

  it('色を変えられるものがあるか。形もタップの演出も無ければ偽、360 度はいつも真', () => {
    expect(hasPaletteColors(withParts([words], undefined))).toBe(false);
    expect(hasPaletteColors(withParts([words], { type: 'none' }))).toBe(false);
    expect(hasPaletteColors(withParts([words], tap))).toBe(true);
    expect(hasPaletteColors(withParts([shape('#000000')], undefined))).toBe(true);
    expect(hasPaletteColors(editConfig)).toBe(true);
  });
});
