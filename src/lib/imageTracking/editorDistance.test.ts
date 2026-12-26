import { describe, expect, it } from 'vitest';
import { editorDistance } from '../../../runtime/image-tracking.js';

const DEG = Math.PI / 180;
const ELEVATION = 50 * DEG;
/** 視点から見て、画像の手前の辺の横幅が、画面の横幅のどれだけを占めるか（縦の画角 60 度） */
const share = (distance: number, view: number, image: number) =>
  0.5 / ((distance - (image / 2) * Math.cos(ELEVATION)) * Math.tan(30 * DEG) * view);

describe('画像トラッキングの編集画面の、開いたときの遠さ（editor-narrow-width.md）', () => {
  it.each([
    ['縦持ちの iPad・正方形の画像', 295 / 884, 1],
    ['縦持ちの iPad・縦長の画像', 295 / 884, 1.25],
    ['縦持ちの iPad・横長の画像', 295 / 884, 0.67],
    ['少し広い窓・縦長の画像', 336 / 884, 1.5],
  ])('R7: %sは、手前の辺まで横に収まる所まで引く', (_, view, image) => {
    const distance = editorDistance(view, image, ELEVATION);
    expect(distance).toBeGreaterThan(2.3);
    expect(distance).toBeLessThan(4);
    expect(share(distance, view, image)).toBeLessThanOrEqual(0.92);
    expect(share(distance, view, image)).toBeGreaterThan(0.9);
  });

  it.each([
    ['1440×900', 792 / 760, 1],
    ['1024×1024', 495 / 884, 0.67],
  ])('R7: 横に余裕がある窓（%s）では、いままでと同じ遠さ', (_, view, image) => {
    expect(editorDistance(view, image, ELEVATION)).toBe(2.3);
  });

  it('R7: とても細いビューでも、手で引ける所（4）より遠くにはしない', () => {
    expect(editorDistance(0.2, 1, ELEVATION)).toBe(4);
  });
});
