import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import type { ImageColors } from '../images/imageColors';
import type { Lp } from './config';
import { logoThemes } from './logoThemes';
import { applyLpTheme, type LpTheme, themeColors, usesLpTheme } from './lpThemes';
import { contrast, lpGrounds } from './readability';

const lp: Lp = { ...editConfig.lp, font: 'mincho', buttonRadius: 'square' };
const clear = (...main: [string, number][]): ImageColors => ({
  main: main.map(([color, share]) => ({ color, share })),
});
const painted = (edge: string, ...main: [string, number][]) => ({ ...clear(...main), edge });
const names = (themes: LpTheme[] | null) => themes?.map((t) => t.name);
const named = (themes: LpTheme[] | null, name: string) =>
  themes?.find((t) => t.name === name) as LpTheme;

describe('logoThemes（docs/specs/editor-logo-colors.md）', () => {
  it('透けた地の赤いロゴ: 白地・淡い色・濃い色を、赤いボタンで作る', () => {
    const themes = logoThemes(clear(['#D7263D', 100]), lp);
    expect(names(themes)).toEqual(['白地', '淡い色', '濃い色']);
    expect(themes?.map((t) => t.look.buttonColor)).toEqual(['#D7263D', '#D7263D', '#D7263D']);
    expect(themes?.map((t) => t.look.buttonTextColor)).toEqual(['#FFFFFF', '#FFFFFF', '#FFFFFF']);
    expect(themeColors(named(themes, '白地'))).toEqual(['#FFFFFF']);
    expect(named(themes, '濃い色').look.textColor).toBe('#FFFFFF');
  });

  it('書体とボタンの角は、いまの LP のまま', () => {
    for (const { look } of logoThemes(clear(['#D7263D', 100]), lp) as LpTheme[]) {
      expect([look.font, look.buttonRadius]).toEqual(['mincho', 'square']);
    }
  });

  it('当てると、いまの配色として見分けられる', () => {
    const config = { ...editConfig, lp };
    const pale = named(logoThemes(clear(['#D7263D', 100]), lp), '淡い色');
    const next = applyLpTheme(config, pale);
    const again = logoThemes(clear(['#D7263D', 100]), next.lp) as LpTheme[];
    expect(again.filter((t) => usesLpTheme(next.lp, t)).map((t) => t.name)).toEqual(['淡い色']);
  });

  it.each([
    ['黒と灰色', clear(['#000000', 60], ['#808080', 40])],
    ['差が 39 の色', clear(['#646464', 50], ['#648B70', 50])],
  ])('%s だけのロゴは null', (_, colors) => {
    expect(logoThemes(colors, lp)).toBeNull();
  });

  it('差が 40 の色は、ロゴの色とみる', () => {
    expect(logoThemes(clear(['#143C14', 100]), lp)?.[0]?.look.buttonColor).toBe('#143C14');
  });

  it('広い黒があっても、ロゴの色は色の付いたほう。黒が溶ける濃い色は出さない', () => {
    const themes = logoThemes(clear(['#000000', 60], ['#D7263D', 40]), lp);
    expect(names(themes)).toEqual(['白地', '淡い色']);
    expect(themes?.[0]?.look.buttonColor).toBe('#D7263D');
  });

  it('見える面積がちょうど 70% なら出し、69% なら出さない', () => {
    const dark = (black: number) =>
      names(logoThemes(clear(['#D7263D', 100 - black], ['#000000', black]), lp));
    expect(dark(30)).toContain('濃い色');
    expect(dark(31)).not.toContain('濃い色');
  });

  it('ロゴの色が背景に溶けるボタンは、ロゴのほかの色にする', () => {
    const themes = logoThemes(clear(['#E8A200', 60], ['#808080', 10], ['#14213D', 30]), lp);
    expect(named(themes, '白地').look).toMatchObject({
      buttonColor: '#14213D',
      buttonTextColor: '#FFFFFF',
    });
  });

  it('ほかの色も無ければ、ボタンは文字と同じ色にする', () => {
    const { look } = named(logoThemes(clear(['#E8A200', 100]), lp), '白地');
    expect(look.buttonColor).toBe(look.textColor);
    expect(look.buttonTextColor).toBe('#FFFFFF');
  });

  it('黄は白と明るさが近くても、色の差で見える。ボタンにするのは濃い色だけ', () => {
    const themes = logoThemes(clear(['#FFD84D', 60], ['#14213D', 40]), lp);
    expect(names(themes)).toEqual(['白地', '淡い色']);
    expect(themes?.map((t) => t.look.buttonColor)).toEqual(['#14213D', '#14213D']);
    const deep = named(logoThemes(clear(['#FFD84D', 100]), lp), '濃い色');
    expect(deep.look).toMatchObject({ buttonColor: '#FFD84D', buttonTextColor: '#222222' });
  });

  it('白に近い桃色だけのロゴは、白地・淡い色に溶けるので、濃い色だけ', () => {
    expect(names(logoThemes(clear(['#F8C8DC', 100]), lp))).toEqual(['濃い色']);
  });

  it.each(['#FFFFFF', '#FDFEFC', '#FFF8E0', '#D8D8D8'])(
    'まわりが %s のロゴは、その色の白地だけ',
    (edge) => {
      const themes = logoThemes(painted(edge, [edge, 70], ['#D7263D', 30]), lp);
      expect(names(themes)).toEqual(['白地']);
      expect(themeColors(themes?.[0] as LpTheme)).toEqual([edge]);
    },
  );

  it.each(['#FFF200', '#FFFF99', '#D7FFFF'])(
    'まわりが %s のロゴは、明るくても白とはみない',
    (edge) => {
      const themes = logoThemes(painted(edge, [edge, 70], ['#D7263D', 30]), lp);
      expect(names(themes)).toEqual(['白地', '淡い色', 'ロゴの地']);
      expect(themeColors(themes?.[0] as LpTheme)).toEqual(['#FFFFFF']);
      expect(themeColors(themes?.[2] as LpTheme)).toEqual([edge]);
    },
  );

  it.each(['#D7263D', '#2E8B57', '#7C3AED', '#E8A200'])(
    '%s のロゴ: 背景に模様があっても、文字を暗くして同じ配色を出す',
    (color) => {
      const dots = { ...lp, pattern: 'dots' as const };
      expect(names(logoThemes(clear([color, 100]), dots))).toEqual(['白地', '淡い色', '濃い色']);
      const white = painted('#FFFFFF', ['#FFFFFF', 70], [color, 30]);
      expect(names(logoThemes(white, dots))).toEqual(['白地']);
    },
  );

  describe('絵柄が面で埋まったロゴ（カード型・丸いバッジ・余白なしで切り抜いたもの）', () => {
    const filled = (...main: [string, number][]) =>
      logoThemes({ ...clear(...main), filled: true }, lp);

    it('白がいちばん広ければ、その色の白地だけ（白い面が、色の付いた背景に浮くため）', () => {
      const white = filled(['#FEFEFE', 80], ['#D7263D', 20]);
      expect(names(white)).toEqual(['白地']);
      expect(themeColors(white?.[0] as LpTheme)).toEqual(['#FEFEFE']);
    });

    it('白抜きのあるバッジは、白を面の中の色とみて、白地・淡い色も出す', () => {
      expect(names(filled(['#D7263D', 60], ['#FFFFFF', 40]))).toEqual(['白地', '淡い色']);
    });

    it('濃い色は、白が 30% までなら出し、31% なら出さない', () => {
      const all = ['白地', '淡い色', '濃い色'];
      expect(names(filled(['#D7263D', 70], ['#FFFFFF', 30]))).toEqual(all);
      expect(names(filled(['#D7263D', 69], ['#FFFFFF', 31]))).toEqual(['白地', '淡い色']);
    });

    it('面の色が溶ける背景は出さない', () => {
      expect(names(filled(['#14213D', 100]))).toEqual(['白地', '淡い色']);
    });
  });

  it('面で埋まっていない白い文字のロゴは、白が見える濃い色だけ', () => {
    expect(names(logoThemes(clear(['#FFFFFF', 80], ['#D7263D', 20]), lp))).toEqual(['濃い色']);
  });

  it('まわりが紺のロゴは、濃い色の代わりにロゴの地を出す', () => {
    const themes = logoThemes(painted('#14213D', ['#14213D', 80], ['#FFD84D', 20]), lp);
    expect(names(themes)).toEqual(['白地', '淡い色', 'ロゴの地']);
    expect(named(themes, 'ロゴの地').look).toMatchObject({
      background: { type: 'solid', color: '#14213D' },
      textColor: '#FFFFFF',
      buttonColor: '#FFD84D',
      buttonTextColor: '#222222',
    });
  });

  it('まわりが明るい黄のロゴの地では、文字はロゴの色を暗くした色', () => {
    const { look } = named(
      logoThemes(painted('#FFD84D', ['#FFD84D', 80], ['#14213D', 20]), lp),
      'ロゴの地',
    );
    expect(look.textColor).not.toBe('#FFFFFF');
    expect(look.buttonColor).toBe('#14213D');
  });

  it('文字を読めないまわりの色では、ロゴの地を出さない', () => {
    const themes = logoThemes(painted('#D7263D', ['#D7263D', 80], ['#FFFFFF', 20]), lp);
    expect(names(themes)).toEqual(['白地', '淡い色']);
  });

  // 白地で見えるかの境目。明るさの比 1.5 の両側と、いちばん離れた成分の差 102 の両側
  it.each([
    ['#FFCC99', 1.47, true],
    ['#FFCD9A', 1.46, false],
    ['#D0D8FF', 1.41, false],
    ['#C8D0FF', 1.52, true],
  ])('%s（白との比 %d）が白地で見えるか: %s', (color, ratio, seen) => {
    expect(contrast('#FFFFFF', [color])).toBeCloseTo(ratio, 1);
    expect(names(logoThemes(clear([color, 100]), lp))?.includes('白地')).toBe(seen);
  });

  it('どの背景にも溶けるロゴは、空', () => {
    const colors = clear(['#FFFFFF', 45], ['#000000', 45], ['#D7263D', 10]);
    expect(logoThemes(colors, lp)).toEqual([]);
  });

  const shades = [
    ...['#D7263D', '#F46036', '#FFD84D', '#2E8B57', '#1BB0CE', '#1D4ED8', '#7C3AED', '#EC4899'],
    ...['#7B4A12', '#14213D', '#F8C8DC', '#B2E5B5', '#808000', '#00FF00', '#0000FF', '#FF00FF'],
  ];
  it.each(
    shades.flatMap((color) => (['none', 'dots'] as const).map((pattern) => [color, pattern])),
  )('%s のロゴ・模様 %s: 出した配色は、文字もボタンも読める', (color, pattern) => {
    const styled = { ...lp, pattern: pattern as Lp['pattern'] };
    const edges = [undefined, color, '#FFFFFF'];
    const all = edges.flatMap(
      (edge) =>
        logoThemes(
          { ...clear([color as string, 100]), ...(edge && { edge }) },
          styled,
        ) as LpTheme[],
    );
    expect(all.length).toBeGreaterThan(0);
    for (const { look } of all) {
      const grounds = themeColors({ id: '', name: '', look });
      expect(contrast(look.textColor, lpGrounds({ ...styled, ...look }), 0.7)).toBeGreaterThan(4.5);
      expect(contrast(look.buttonTextColor, [look.buttonColor])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(look.buttonColor, grounds)).toBeGreaterThanOrEqual(3);
    }
  });
});
