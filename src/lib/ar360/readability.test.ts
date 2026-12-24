import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import type { Lp } from './config';
import { EXAMPLE_IDS, exampleConfig } from './examples';
import { LP_THEMES } from './lpThemes';
import {
  contrast,
  hardToRead,
  LP_PATTERN_OPACITY,
  LP_TEXT_OPACITY,
  lpGrounds,
  patternHurts,
} from './readability';

describe('contrast', () => {
  it('白と黒は 21、同じ色は 1。順番と大文字・小文字に依らない', () => {
    expect(contrast('#ffffff', ['#000000'])).toBeCloseTo(21, 5);
    expect(contrast('#000000', ['#FFFFFF'])).toBeCloseTo(21, 5);
    expect(contrast('#ABCDEF', ['#abcdef'])).toBe(1);
  });

  it('赤・緑・青を別の重みで見る', () => {
    expect(contrast('#FF0000', ['#000000'])).toBeCloseTo((0.2126 + 0.05) / 0.05, 3);
    expect(contrast('#00FF00', ['#000000'])).toBeCloseTo((0.7152 + 0.05) / 0.05, 3);
    expect(contrast('#0000FF', ['#000000'])).toBeCloseTo((0.0722 + 0.05) / 0.05, 3);
  });

  it('薄めて出す文字は、下地と混ぜた色で比べる', () => {
    // 白地に黒の 80% は #333333
    expect(contrast('#000000', ['#FFFFFF'], 0.8)).toBeCloseTo(contrast('#333333', ['#FFFFFF']), 5);
  });

  it('色味の違うグラデーションでは、両端より暗くなる途中も見る', () => {
    const colors = ['#0984E3', '#FF0000'];
    for (const end of colors) expect(contrast('#000000', [end])).toBeGreaterThan(4.5);
    // 上から 55% ほどの、sRGB で混ぜた色
    expect(contrast('#000000', colors)).toBeLessThanOrEqual(contrast('#000000', ['#903B66']));
    expect(contrast('#000000', colors)).toBeLessThan(3.1);
    expect(contrast('#000000', colors)).toBeCloseTo(contrast('#000000', [...colors].reverse()), 5);
    expect(hardToRead('#FFFFFF', colors)).toEqual({ fix: null });
  });

  it('グラデーションでは読みにくいほうの端で見て、間の明るさならほぼ 1', () => {
    const light = ['#FFFFFF', '#CCCCCC'];
    expect(contrast('#222222', light)).toBeCloseTo(contrast('#222222', ['#CCCCCC']), 5);
    expect(contrast('#FFFFFF', ['#000000', '#333333'])).toBeCloseTo(
      contrast('#FFFFFF', ['#333333']),
      5,
    );
    expect(contrast('#808080', ['#000000', '#FFFFFF'])).toBeLessThan(1.1);
    expect(contrast('#808080', ['#FFFFFF', '#000000'])).toBeLessThan(1.1);
  });
});

describe('hardToRead', () => {
  it('比が 4.5 以上なら null、足りなければ直す色を返す（#767676 は 4.54、#777777 は 4.48）', () => {
    expect(hardToRead('#767676', ['#FFFFFF'])).toBeNull();
    expect(hardToRead('#777777', ['#FFFFFF'])).toEqual({
      fix: { color: '#222222', name: '濃い灰色' },
    });
  });

  it('濃い下地では白、濃い灰色でも白でも足りない下地では黒を勧める', () => {
    expect(hardToRead('#333333', ['#1A1A2E'])?.fix).toEqual({ color: '#FFFFFF', name: '白' });
    expect(contrast('#222222', ['#E8590C'])).toBeLessThan(4.5);
    expect(contrast('#FFFFFF', ['#E8590C'])).toBeLessThan(4.5);
    expect(hardToRead('#FFD84D', ['#E8590C'])?.fix).toEqual({ color: '#000000', name: '黒' });
  });

  it('LP の文字は 0.85 で薄まる分も見る（#5E5E5E は 4.53、#5F5F5F は 4.48）', () => {
    expect(hardToRead('#5E5E5E', ['#FFFFFF'], LP_TEXT_OPACITY)).toBeNull();
    expect(hardToRead('#5F5F5F', ['#FFFFFF'], LP_TEXT_OPACITY)?.fix?.color).toBe('#222222');
    // 薄めなければ #222222 で足りる下地でも、薄まると足りない
    expect(hardToRead('#8A8A8A', ['#8A8A8A'])?.fix?.color).toBe('#222222');
    expect(hardToRead('#8A8A8A', ['#8A8A8A'], LP_TEXT_OPACITY)?.fix?.color).toBe('#000000');
    // 中くらいの灰色では、黒でも白でも足りない
    expect(hardToRead('#FFFFFF', ['#777777'], LP_TEXT_OPACITY)).toEqual({ fix: null });
  });

  it('LP_TEXT_OPACITY は、生成ページの LP の本文の不透明度と同じ', () => {
    const css = readFileSync('runtime/ar360.css', 'utf8');
    const rule = css.slice(css.indexOf('.intro p,\n.lp-list {'));
    expect(rule.slice(0, rule.indexOf('}'))).toContain(`opacity: ${LP_TEXT_OPACITY};`);
  });

  it('薄めない文字（ボタン）なら、どんな灰色の単色でも、必ず直す色がある', () => {
    for (let v = 0; v < 256; v += 1) {
      const ground = `#${v.toString(16).padStart(2, '0').repeat(3)}`;
      expect(hardToRead(ground, [ground])?.fix).not.toBeNull();
    }
  });

  it('グラデーションの両端の明るさが離れすぎていると、直す色が無い', () => {
    expect(hardToRead('#FFFFFF', ['#000000', '#FFFFFF'])).toEqual({ fix: null });
  });

  it('色の書きかけと、下地が分からないときは null', () => {
    expect(hardToRead('#FF', ['#FFFFFF'])).toBeNull();
    expect(hardToRead('#FFFFFF', ['#FFFFFF', '#FFF'])).toBeNull();
    expect(hardToRead('#FFFFFF', [])).toBeNull();
  });
});

describe('lpGrounds', () => {
  const grounds = (background: Lp['background']) => lpGrounds({ ...editConfig.lp, background });

  it('単色・グラデーションの色を返し、画像を敷く背景は空', () => {
    expect(grounds({ type: 'solid', color: '#112233' })).toEqual(['#112233']);
    expect(grounds({ type: 'gradient', from: '#112233', to: '#445566' })).toEqual([
      '#112233',
      '#445566',
    ]);
    expect(grounds({ type: 'blurredPanorama' })).toEqual([]);
    expect(grounds({ type: 'image', file: 'image-1.png', dim: 0.3 })).toEqual([]);
  });

  it('模様があれば、模様の所の色（ボタンの色を 10% 重ねた色）も返す（lp-pattern.md の R6）', () => {
    const lp: Lp = { ...editConfig.lp, buttonColor: '#000000', pattern: 'waves' };
    const solid: Lp = { ...lp, background: { type: 'solid', color: '#FFFFFF' } };
    expect(lpGrounds(solid)).toEqual(['#FFFFFF', '#e6e6e6']);
    expect(lpGrounds({ ...solid, buttonColor: '#00FF00' })).toEqual(['#FFFFFF', '#e6ffe6']);
    const gradient: Lp = {
      ...lp,
      background: { type: 'gradient', from: '#FFFFFF', to: '#000000' },
    };
    expect(lpGrounds(gradient)).toEqual(['#FFFFFF', '#000000', '#000000', '#e6e6e6']);
    // 模様が無い・敷かない背景・色の書きかけでは、背景だけ
    expect(lpGrounds({ ...solid, pattern: 'none' })).toEqual(['#FFFFFF']);
    expect(lpGrounds({ ...lp, background: { type: 'blurredPanorama' } })).toEqual([]);
    expect(lpGrounds({ ...solid, buttonColor: '#FF' })).toEqual(['#FFFFFF']);
    expect(lpGrounds({ ...solid, background: { type: 'solid', color: '#FF' } })).toEqual(['#FF']);
  });

  it('模様なしでぎりぎり読める文字は、模様を敷くと読みにくくなる', () => {
    const lp: Lp = {
      ...editConfig.lp,
      background: { type: 'solid', color: '#FFFFFF' },
      textColor: '#5E5E5E',
      buttonColor: '#222222',
    };
    const problem = (pattern: Lp['pattern']) =>
      hardToRead(lp.textColor, lpGrounds({ ...lp, pattern }), LP_TEXT_OPACITY);
    expect(problem('none')).toBeNull();
    expect(problem('dots')?.fix?.color).toBe('#222222');
  });

  it('patternHurts は、模様をやめれば読めるときだけ真', () => {
    const lp: Lp = {
      ...editConfig.lp,
      background: { type: 'gradient', from: '#0A3F73', to: '#12708F' },
      textColor: '#FFFFFF',
      buttonColor: '#FFD23F',
      pattern: 'dots',
    };
    expect(hardToRead(lp.textColor, lpGrounds(lp), LP_TEXT_OPACITY)).toEqual({ fix: null });
    expect(patternHurts(lp)).toBe(true);
    expect(patternHurts({ ...lp, pattern: 'none' })).toBe(false);
    expect(patternHurts({ ...lp, background: { type: 'solid', color: '#777777' } })).toBe(false);
    expect(patternHurts({ ...lp, background: { type: 'solid', color: '#0A3F73' } })).toBe(false);
  });

  it('LP_PATTERN_OPACITY は、生成ページの模様の濃さと同じ', () => {
    const css = readFileSync('runtime/ar360.css', 'utf8');
    const rule = css.slice(css.indexOf('#lpPattern {'));
    expect(rule.slice(0, rule.indexOf('}'))).toContain(`opacity: ${LP_PATTERN_OPACITY};`);
  });

  it('見た目のセットと用意した例は、どれも読みにくくない', () => {
    const looks = [
      ...LP_THEMES.map((theme) => ({ ...editConfig.lp, ...theme.look })),
      ...EXAMPLE_IDS.map((id) => exampleConfig(id).lp),
    ];
    expect(looks.length).toBeGreaterThan(10);
    for (const lp of looks) {
      expect(hardToRead(lp.textColor, lpGrounds(lp), LP_TEXT_OPACITY)).toBeNull();
      expect(hardToRead(lp.buttonTextColor, [lp.buttonColor])).toBeNull();
    }
  });
});
