import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import { parseArConfig } from '../ar/config';
import { HEX_COLOR, parseAr360Config } from './config';
import {
  applyLpTheme,
  LP_BASIC_THEMES,
  LP_SEASON_THEMES,
  LP_THEMES,
  type LpTheme,
  lookGuide,
  sampleTheme,
  themeBackground,
  themeColors,
  usesLpTheme,
} from './lpThemes';
import { contrast, LP_TEXT_OPACITY, lpGrounds } from './readability';

const theme = (name: string) => LP_THEMES.find((t) => t.name === name) as LpTheme;

/** 注意書き（runtime/ar360.css の .lp-note）の不透明度 */
const NOTE_OPACITY = 0.7;

describe('見本の選択肢（look-choice-samples.md）', () => {
  it('value は look- にセットの id をつなげたものだけを、そのセットとみなす', () => {
    expect(LP_THEMES.map((t) => [t.id, t.name])).toEqual([
      ['simple', 'シンプル'],
      ['pop', 'ポップ'],
      ['sea', '海'],
      ['forest', '森'],
      ['japanese', '和'],
      ['luxury', '高級感'],
      ['nightSky', '夜空'],
      ['future', '近未来'],
      ['newYear', 'お正月'],
      ['valentine', 'バレンタイン'],
      ['sakura', 'さくら'],
      ['hydrangea', 'あじさい'],
      ['summerFestival', '夏祭り'],
      ['sunflower', 'ひまわり'],
      ['autumn', '紅葉'],
      ['halloween', 'ハロウィン'],
      ['christmas', 'クリスマス'],
      ['snow', '雪'],
    ]);
    for (const t of LP_THEMES) expect(sampleTheme(`look-${t.id}`)).toBe(t);
    for (const value of ['sea', 'look-', 'look-space', 'look-seaside', '海']) {
      expect(sampleTheme(value)).toBeUndefined();
    }
  });

  it('Claude に渡す一覧は、セットごとに 1 行', () => {
    const lines = lookGuide().split('\n');
    expect(lines).toHaveLength(LP_THEMES.length);
    for (const [i, t] of LP_THEMES.entries()) {
      const [head, look] = (lines[i] as string).split('）: ');
      expect(head).toBe(`- look-${t.id}（${t.name}`);
      expect(JSON.parse(look as string)).toEqual(t.look);
    }
  });

  it('背景は、1 色なら塗り、2 色なら上から下へのグラデーション', () => {
    expect(themeBackground(theme('和'))).toBe('#F7F2E7');
    expect(themeBackground(theme('海'))).toBe('linear-gradient(#E3F7FB, #9BE3E8)');
  });
});

describe('LP_THEMES', () => {
  it('いつでも使える 8 種類の後に、季節・行事の 10 種類を 1 年の順に持つ', () => {
    // 仕様書の表と同じ
    expect(
      LP_THEMES.map((t) => [
        t.name,
        themeColors(t).join('→'),
        t.look.textColor,
        t.look.buttonColor,
        t.look.buttonTextColor,
        t.look.font,
        t.look.buttonRadius,
      ]),
    ).toEqual([
      ['シンプル', '#FFFFFF', '#222222', '#222222', '#FFFFFF', 'gothic', 'square'],
      ['ポップ', '#FFE45C→#FFB3C7', '#2A123D', '#C2185B', '#FFFFFF', 'rounded', 'pill'],
      ['海', '#E3F7FB→#9BE3E8', '#042534', '#0A5C99', '#FFFFFF', 'gothic', 'rounded'],
      ['森', '#F2EFE2', '#1F2C20', '#2F6B47', '#FFFFFF', 'rounded', 'rounded'],
      ['和', '#F7F2E7', '#2A2A2A', '#B3312D', '#FFFFFF', 'mincho', 'square'],
      ['高級感', '#14110F', '#F3E9D2', '#D4AF37', '#14110F', 'mincho', 'square'],
      ['夜空', '#0B1030→#2A2F6B', '#FFFFFF', '#FFD166', '#1A1A2E', 'gothic', 'pill'],
      ['近未来', '#05060F→#1B1038', '#E8F7FF', '#00E5FF', '#05060F', 'gothic', 'square'],
      ['お正月', '#8E0F19→#660A12', '#FFFAEE', '#F2C14E', '#3A0A0A', 'mincho', 'rounded'],
      ['バレンタイン', '#3B1A14→#5A2A1E', '#FFEFE6', '#FF8FA8', '#3B1A14', 'rounded', 'pill'],
      ['さくら', '#FFF5F8→#FFD6E3', '#431A2A', '#C2386B', '#FFFFFF', 'rounded', 'pill'],
      ['あじさい', '#EEF0FF→#CFD3F7', '#181C3E', '#5B4BB5', '#FFFFFF', 'rounded', 'rounded'],
      ['夏祭り', '#12305E→#0B1E40', '#FFFFFF', '#FF7A4D', '#2A0E05', 'mincho', 'rounded'],
      ['ひまわり', '#FFF7D1→#FFD84A', '#2B1D02', '#1F6B3A', '#FFFFFF', 'gothic', 'pill'],
      ['紅葉', '#FFF3E0→#F7C98B', '#331507', '#B23A12', '#FFFFFF', 'mincho', 'rounded'],
      ['ハロウィン', '#2B1240→#160A24', '#FFF1E0', '#FF8A1F', '#1E0D2C', 'rounded', 'pill'],
      ['クリスマス', '#0F4D2A→#083018', '#FFFFFF', '#F4C542', '#1F1F1F', 'gothic', 'rounded'],
      ['雪', '#F4FAFF→#CFE3F5', '#0C2236', '#2A5FA8', '#FFFFFF', 'gothic', 'pill'],
    ]);
    expect([...LP_BASIC_THEMES, ...LP_SEASON_THEMES]).toEqual(LP_THEMES);
    expect(LP_SEASON_THEMES.map((t) => t.name)).toEqual([
      'お正月',
      'バレンタイン',
      'さくら',
      'あじさい',
      '夏祭り',
      'ひまわり',
      '紅葉',
      'ハロウィン',
      'クリスマス',
      '雪',
    ]);
  });

  it.each(LP_THEMES.map((t) => [t.name, t] as const))(
    '「%s」は、文字もボタンも読める明るさの差がある',
    (_name, t) => {
      const { textColor, buttonColor, buttonTextColor } = t.look;
      for (const color of [...themeColors(t), textColor, buttonColor, buttonTextColor]) {
        expect(color).toMatch(HEX_COLOR);
      }
      for (const background of themeColors(t)) {
        expect(contrast(textColor, [background])).toBeGreaterThanOrEqual(4.5);
        expect(contrast(textColor, [background], NOTE_OPACITY)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(buttonColor, [background])).toBeGreaterThanOrEqual(3);
      }
      // 模様を敷いた所でも同じ（lp-pattern.md の R6）
      const grounds = lpGrounds({ ...editConfig.lp, ...t.look, pattern: 'waves' });
      expect(grounds.length).toBe(themeColors(t).length * 2);
      expect(contrast(textColor, grounds, LP_TEXT_OPACITY)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(buttonColor, grounds)).toBeGreaterThanOrEqual(3);
      expect(contrast(buttonTextColor, [buttonColor])).toBeGreaterThanOrEqual(4.5);
    },
  );
});

it.each(LP_SEASON_THEMES.map((t) => [t.name, t] as const))(
  '季節・行事の「%s」は、模様を敷いた所の注意書きも読める（lp-season-themes.md の R1）',
  (_name, t) => {
    const grounds = lpGrounds({ ...editConfig.lp, ...t.look, pattern: 'waves' });
    expect(contrast(t.look.textColor, grounds, NOTE_OPACITY)).toBeGreaterThanOrEqual(4.5);
  },
);

describe('applyLpTheme', () => {
  it('6 つの項目だけを変え、部品・揃え・縦の位置は変えない', () => {
    const next = applyLpTheme(editConfig, theme('和'));
    expect(next).toEqual({
      ...editConfig,
      lp: {
        align: 'center',
        verticalPosition: 'center',
        blocks: editConfig.lp.blocks,
        background: { type: 'solid', color: '#F7F2E7' },
        textColor: '#2A2A2A',
        buttonColor: '#B3312D',
        buttonTextColor: '#FFFFFF',
        font: 'mincho',
        buttonRadius: 'square',
      },
    });
    // 元の設定は書き換えない
    expect(editConfig.lp.textColor).toBe('#14213D');
    expect(parseAr360Config(next).ok).toBe(true);
  });

  it.each([{ type: 'image', file: 'image-2.png', dim: 0.3 }, { type: 'blurredPanorama' }] as const)(
    '$type の背景も色に置き換え、画像トラッキングの LP にも使える',
    (background) => {
      const before = { ...itConfig, lp: { ...itConfig.lp, background } };
      const night = theme('夜空');
      const next = applyLpTheme(before, night);
      expect(next).toEqual({ ...before, lp: { ...before.lp, ...night.look } });
      expect(next.lp.background).toEqual({ type: 'gradient', from: '#0B1030', to: '#2A2F6B' });
      expect(parseArConfig(next).ok).toBe(true);
    },
  );

  it('いまと同じセットなら、小文字で書かれていても設定を変えない', () => {
    const applied = applyLpTheme(editConfig, theme('和'));
    const lower = {
      ...applied,
      lp: {
        ...applied.lp,
        background: { type: 'solid' as const, color: '#f7f2e7' },
        textColor: '#2a2a2a',
        buttonColor: '#b3312d',
        buttonTextColor: '#ffffff',
      },
    };
    expect(applyLpTheme(lower, theme('和'))).toBe(lower);
  });
});

describe('usesLpTheme', () => {
  it('6 つとも同じときだけ真', () => {
    const { lp } = applyLpTheme(editConfig, theme('海'));
    expect(usesLpTheme(lp, theme('海'))).toBe(true);
    expect(LP_THEMES.filter((t) => usesLpTheme(lp, t))).toEqual([theme('海')]);
    expect(usesLpTheme(editConfig.lp, theme('海'))).toBe(false);
    // 模様はセットに含まれず、選んでも残る（lp-pattern.md の R5）
    const waves = applyLpTheme({ ...editConfig, lp: { ...lp, pattern: 'waves' } }, theme('和')).lp;
    expect(waves.pattern).toBe('waves');
    expect(usesLpTheme(waves, theme('和'))).toBe(true);
    const changes = [
      { background: { type: 'solid', color: '#E3F7FB' } },
      { background: { type: 'gradient', from: '#E3F7FB', to: '#000000' } },
      { textColor: '#000000' },
      { buttonColor: '#000000' },
      { buttonTextColor: '#000000' },
      { font: 'mincho' },
      { buttonRadius: 'pill' },
    ] as const;
    for (const change of changes) {
      expect(usesLpTheme({ ...lp, ...change }, theme('海'))).toBe(false);
    }
  });
});
