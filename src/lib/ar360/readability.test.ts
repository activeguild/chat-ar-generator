import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import type { Lp } from './config';
import { EXAMPLE_IDS, exampleConfig } from './examples';
import { LP_THEMES } from './lpThemes';
import { contrast, hardToRead, lpGrounds, luminance } from './readability';

describe('luminance・contrast', () => {
  it('白は 1、黒は 0 で、比は 21。順番に依らない', () => {
    expect(luminance('#FFFFFF')).toBeCloseTo(1, 5);
    expect(luminance('#000000')).toBe(0);
    expect(contrast('#ffffff', ['#000000'])).toBeCloseTo(21, 5);
    expect(contrast('#000000', ['#FFFFFF'])).toBeCloseTo(21, 5);
  });

  it('赤・緑・青を別の重みで見る', () => {
    expect(luminance('#FF0000')).toBeCloseTo(0.2126, 4);
    expect(luminance('#00FF00')).toBeCloseTo(0.7152, 4);
    expect(luminance('#0000FF')).toBeCloseTo(0.0722, 4);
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

  it('グラデーションでは読みにくいほうの端で見て、間の明るさなら 1', () => {
    const light = ['#FFFFFF', '#CCCCCC'];
    expect(contrast('#222222', light)).toBeCloseTo(contrast('#222222', ['#CCCCCC']), 5);
    expect(contrast('#FFFFFF', ['#000000', '#333333'])).toBeCloseTo(
      contrast('#FFFFFF', ['#333333']),
      5,
    );
    expect(contrast('#808080', ['#000000', '#FFFFFF'])).toBe(1);
    expect(contrast('#808080', ['#FFFFFF', '#000000'])).toBe(1);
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

  it('どんな灰色の単色でも、必ず直す色がある', () => {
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

  it('見た目のセットと用意した例は、どれも読みにくくない', () => {
    const looks = [
      ...LP_THEMES.map((theme) => ({ ...editConfig.lp, ...theme.look })),
      ...EXAMPLE_IDS.map((id) => exampleConfig(id).lp),
    ];
    expect(looks.length).toBeGreaterThan(10);
    for (const lp of looks) {
      expect(hardToRead(lp.textColor, lpGrounds(lp))).toBeNull();
      expect(hardToRead(lp.buttonTextColor, [lp.buttonColor])).toBeNull();
    }
  });
});
